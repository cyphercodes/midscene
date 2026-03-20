/**
 * Local static page benchmark runner.
 *
 * Serves saved HTML pages via localhost, runs Midscene agent against them.
 * 100% reproducible — no network, no CAPTCHA, no content changes.
 *
 * Usage:
 *   npx tsx local-pages/runner-local.ts
 *   npx tsx local-pages/runner-local.ts --only github-react-stars
 *   npx tsx local-pages/runner-local.ts --headed
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({
  path: path.join(__dirname, '../../../../.env'),
  override: true,
});

import { PlaywrightAgent } from '@midscene/web/playwright';
import { chromium } from 'playwright';
import { LOCAL_TASKS } from './dataset-local';
import type { LocalTask } from './dataset-local';

const args = process.argv.slice(2);
const getArg = (name: string) => {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 ? args[idx + 1] : undefined;
};
const hasFlag = (name: string) => args.includes(`--${name}`);

const PORT = Number(getArg('port')) || 8765;
const outputDir = getArg('output') || path.join(__dirname, '..', 'results');
const onlyTask = getArg('only');
const trials = Number(getArg('trials')) || 1;

// ---------------------------------------------------------------------------
// Local HTTP server
// ---------------------------------------------------------------------------
function startServer(): http.Server {
  const server = http.createServer((req, res) => {
    const fileName = (req.url || '/').slice(1);
    const filePath = path.join(__dirname, fileName);
    if (existsSync(filePath) && filePath.endsWith('.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(readFileSync(filePath));
    } else {
      res.writeHead(404);
      res.end('Not Found');
    }
  });
  server.listen(PORT);
  return server;
}

// ---------------------------------------------------------------------------
// Types & helpers
// ---------------------------------------------------------------------------
interface LocalResult {
  taskId: string;
  question: string;
  answerKeywords: string[];
  agentAnswer: string | null;
  matched: boolean;
  error: string | null;
  totalSteps: number;
  totalTimeMs: number;
  tokenUsage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
}

function extractTokenUsage(dumpStr: string) {
  let inputTokens = 0;
  let outputTokens = 0;
  try {
    const dump = JSON.parse(dumpStr);
    for (const exec of dump?.executions || []) {
      for (const task of exec?.tasks || []) {
        const usage = task?.usage;
        if (usage) {
          inputTokens += usage.prompt_tokens || usage.input_tokens || 0;
          outputTokens += usage.completion_tokens || usage.output_tokens || 0;
        }
      }
    }
  } catch {}
  return { inputTokens, outputTokens };
}

function checkAnswer(answer: string | null, keywords: string[]): boolean {
  if (!answer) return false;
  const ans = answer.toLowerCase();
  // If no keywords, any non-empty answer is valid
  if (keywords.length === 0) return ans.length > 10;
  // Any keyword match = success
  return keywords.some((kw) => ans.includes(kw.toLowerCase()));
}

// ---------------------------------------------------------------------------
// Run a single task
// ---------------------------------------------------------------------------
async function runTask(task: LocalTask): Promise<LocalResult> {
  const start = Date.now();
  const result: LocalResult = {
    taskId: task.id,
    question: task.ques,
    answerKeywords: task.answerKeywords,
    agentAnswer: null,
    matched: false,
    error: null,
    totalSteps: 0,
    totalTimeMs: 0,
    tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  };

  let browser: any = null;
  let agent: PlaywrightAgent | null = null;

  try {
    browser = await chromium.launch({ headless: !hasFlag('headed') });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    context.setDefaultTimeout(60000);
    const page = await context.newPage();

    const url = `http://localhost:${PORT}/${task.file}`;
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await new Promise((r) => setTimeout(r, 2000));

    agent = new PlaywrightAgent(page, {
      testId: task.id,
      generateReport: true,
      reportFileName: `local-${task.id}`,
      replanningCycleLimit: 50,
    });

    const answer = await Promise.race([
      agent.aiAct(
        `Look at this page and answer the following question. Provide a concise answer.\n\nQuestion: ${task.ques}`,
      ),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('Task timeout')), 180000),
      ),
    ]);

    result.agentAnswer = answer || null;
  } catch (err: any) {
    result.error = err.message || String(err);
  }

  // Collect metrics even on error
  if (agent) {
    try {
      const dumpStr = agent.dumpDataString();
      const { inputTokens, outputTokens } = extractTokenUsage(dumpStr);
      result.tokenUsage = {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
      };
      const dump = JSON.parse(dumpStr);
      let steps = 0;
      for (const exec of dump?.executions || []) {
        steps += (exec?.tasks || []).length;
      }
      result.totalSteps = steps;
    } catch {}
    try {
      await agent.destroy();
    } catch {}
  }
  if (browser) {
    try {
      await browser.close();
    } catch {}
  }

  result.totalTimeMs = Date.now() - start;
  result.matched = checkAnswer(result.agentAnswer, task.answerKeywords);

  return result;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log('Local Static Page Benchmark');
  console.log(`Port: ${PORT} | Trials: ${trials}`);
  console.log(`Tasks: ${LOCAL_TASKS.length}`);

  const server = startServer();
  console.log(`Server started on http://localhost:${PORT}`);

  if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });

  let tasks = LOCAL_TASKS;
  if (onlyTask) tasks = tasks.filter((t) => t.id === onlyTask);

  const results: LocalResult[] = [];

  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    console.log(`\n[${i + 1}/${tasks.length}] ${task.id}`);
    console.log(`  Q: ${task.ques}`);

    let bestResult: LocalResult | null = null;

    for (let trial = 1; trial <= trials; trial++) {
      if (trials > 1) console.log(`  Trial ${trial}/${trials}`);

      const r = await runTask(task);

      if (!bestResult || (!bestResult.matched && r.matched)) {
        bestResult = r;
      } else if (bestResult.matched && r.matched) {
        if (r.tokenUsage.totalTokens < bestResult.tokenUsage.totalTokens) {
          bestResult = r;
        }
      }

      if (r.matched) {
        if (trials > 1) console.log(`  ✅ Succeeded on trial ${trial}`);
        break;
      }
    }

    const r = bestResult!;
    results.push(r);

    const status = r.error ? '❌ ERR' : r.matched ? '✅ OK' : '⚠️ MISS';
    console.log(
      `  ${status} | ${r.totalSteps} steps | ${r.tokenUsage.totalTokens.toLocaleString()} tokens | ${(r.totalTimeMs / 1000).toFixed(1)}s`,
    );
    console.log(`  Keywords: [${task.answerKeywords.join(', ')}]`);
    console.log(
      `  Answer: ${(r.agentAnswer || r.error || '(none)').slice(0, 120)}`,
    );
  }

  // Summary
  const matched = results.filter((r) => r.matched).length;
  const errored = results.filter((r) => r.error).length;
  const missed = results.filter((r) => !r.matched && !r.error).length;
  const okResults = results.filter((r) => r.matched);
  const totalTokens = results.reduce((s, r) => s + r.tokenUsage.totalTokens, 0);
  const okTokens = okResults.reduce((s, r) => s + r.tokenUsage.totalTokens, 0);

  console.log(`\n${'='.repeat(60)}`);
  console.log(
    `RESULTS: ${matched}/${results.length} matched | ${missed} missed | ${errored} errors`,
  );
  console.log(
    `Tokens: total=${totalTokens.toLocaleString()} | matched avg=${okResults.length > 0 ? Math.round(okTokens / okResults.length).toLocaleString() : 0}`,
  );
  console.log('='.repeat(60));

  // Per-task table
  console.log(
    `\n${'Task'.padEnd(30)} ${'Result'.padEnd(8)} ${'Steps'.padEnd(6)} ${'Tokens'.padEnd(10)} ${'Time'.padEnd(8)}`,
  );
  console.log('-'.repeat(65));
  for (const r of results) {
    const status = r.error ? 'ERR' : r.matched ? 'OK' : 'MISS';
    console.log(
      `${r.taskId.padEnd(30)} ${status.padEnd(8)} ${String(r.totalSteps).padEnd(6)} ${r.tokenUsage.totalTokens.toLocaleString().padStart(8)}  ${(r.totalTimeMs / 1000).toFixed(1).padStart(6)}s`,
    );
  }

  const outPath = path.join(outputDir, `local-midscene-${Date.now()}.json`);
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        framework: 'midscene',
        timestamp: new Date().toISOString(),
        totalTasks: results.length,
        matched,
        errored,
        missed,
        totalTokens,
        avgTokens: Math.round(totalTokens / results.length),
        matchedAvgTokens:
          okResults.length > 0 ? Math.round(okTokens / okResults.length) : 0,
        results,
      },
      null,
      2,
    ),
  );
  console.log(`\nSaved to: ${outPath}`);

  server.close();
}

main().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});
