'use strict';
const q = t => `"""\n${t}\n"""`;
/** Prompt templates used by the right-click "Ask AI" actions. `ask` only attaches the quote and lets the user type. */
const PROMPTS = {
  ask: () => '',
  explain: t => `Explain the following clearly and concisely, assuming I'm new to the topic:\n\n${q(t)}`,
  summarize: t => `Summarize the following in a few short bullet points:\n\n${q(t)}`,
  translate: t => `Translate the following into English. If it is already English, translate it into Spanish. Mention the detected source language on the first line.\n\n${q(t)}`,
  define: t => `Define "${t}" in plain language, with one example sentence.`,
  rewrite: t => `Rewrite the following so it is clearer and better written. Keep the meaning and tone. Return only the rewritten text:\n\n${q(t)}`,
  grammar: t => `Fix the grammar, spelling and punctuation in the following. Return only the corrected text:\n\n${q(t)}`,
  'page-summary': () => 'Summarize this page: say what it is, then give the key points as short bullets.',
  'page-keypoints': () => 'List the most important facts, numbers and takeaways from this page.',
  'page-eli5': () => 'Explain what this page is about in simple terms, as if to someone new to the subject.'
};
module.exports = { PROMPTS };
