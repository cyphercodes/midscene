/**
 * Local static page tasks for reproducible benchmarking.
 * Pages are saved HTML snapshots served via localhost.
 * No network, no CAPTCHA, no content changes — 100% reproducible.
 *
 * Only includes pages that render correctly as static HTML (no SPA).
 */

export interface LocalTask {
  id: string;
  file: string;
  ques: string;
  /** Keywords that should appear in the answer (case-insensitive, any match = success) */
  answerKeywords: string[];
}

export const LOCAL_TASKS: LocalTask[] = [
  // --- GitHub React (487KB) - Repository page ---
  {
    id: 'github-react-stars',
    file: 'github-react.html',
    ques: 'How many stars does this repository have?',
    answerKeywords: ['244k', '244,'],
  },
  {
    id: 'github-react-description',
    file: 'github-react.html',
    ques: 'What is the description of this repository?',
    answerKeywords: ['library for web and native user interfaces'],
  },
  {
    id: 'github-react-language',
    file: 'github-react.html',
    ques: 'What is the primary programming language of this repository?',
    answerKeywords: ['javascript'],
  },
  {
    id: 'github-react-license',
    file: 'github-react.html',
    ques: 'What license does this repository use?',
    answerKeywords: ['mit'],
  },

  // --- ArXiv Paper (52KB) - Paper abstract page ---
  {
    id: 'arxiv-attention-title',
    file: 'arxiv-attention.html',
    ques: 'What is the title of this paper?',
    answerKeywords: ['attention is all you need'],
  },
  {
    id: 'arxiv-attention-authors',
    file: 'arxiv-attention.html',
    ques: 'Who are the first two authors of this paper?',
    answerKeywords: ['vaswani', 'shazeer'],
  },
  {
    id: 'arxiv-attention-submitted',
    file: 'arxiv-attention.html',
    ques: 'When was this paper originally submitted?',
    answerKeywords: ['2017', 'jun'],
  },

  // --- Wikipedia Tokyo (1.5MB) - Complex info page ---
  {
    id: 'wiki-tokyo-mayor',
    file: 'wikipedia-tokyo.html',
    ques: 'Who is the governor of Tokyo mentioned on this page?',
    answerKeywords: ['koike', 'yuriko'],
  },
  {
    id: 'wiki-tokyo-population',
    file: 'wikipedia-tokyo.html',
    ques: 'What is the population of Tokyo according to the infobox on this page?',
    answerKeywords: ['14', '13,960', '13.96'],
  },

  // --- Wolfram Alpha (98KB) - Math result page ---
  {
    id: 'wolfram-integral',
    file: 'wolframalpha-integral.html',
    ques: 'What is the indefinite integral result shown on this page?',
    answerKeywords: ['sin', 'cos'],
  },

  // --- Hugging Face (248KB) - Model page ---
  {
    id: 'hf-llama2-license',
    file: 'huggingface-llama2.html',
    ques: 'What license is this model released under?',
    answerKeywords: ['llama2', 'llama 2'],
  },
  {
    id: 'hf-llama2-type',
    file: 'huggingface-llama2.html',
    ques: 'What type of model is this? (e.g., text generation, image classification)',
    answerKeywords: ['text generation', 'text-generation', 'language model'],
  },
];
