'use strict';
/** Default settings + catalogs shared by main and (via IPC) every page. */

const SEARCH_ENGINES = [
  { id: 'ax',         name: 'AX Search',   url: 'ax://search?q=%s',                       suggest: 'ddg' },
  { id: 'google',     name: 'Google',      url: 'https://www.google.com/search?q=%s',     suggest: 'google' },
  { id: 'duckduckgo', name: 'DuckDuckGo',  url: 'https://duckduckgo.com/?q=%s',           suggest: 'ddg' },
  { id: 'bing',       name: 'Bing',        url: 'https://www.bing.com/search?q=%s',       suggest: 'bing' },
  { id: 'brave',      name: 'Brave Search',url: 'https://search.brave.com/search?q=%s',   suggest: 'ddg' },
  { id: 'startpage',  name: 'Startpage',   url: 'https://www.startpage.com/do/search?q=%s', suggest: 'ddg' },
  { id: 'ecosia',     name: 'Ecosia',      url: 'https://www.ecosia.org/search?q=%s',     suggest: 'ddg' },
  { id: 'kagi',       name: 'Kagi',        url: 'https://kagi.com/search?q=%s',           suggest: 'ddg' },
  { id: 'qwant',      name: 'Qwant',       url: 'https://www.qwant.com/?q=%s',            suggest: 'ddg' },
  { id: 'yahoo',      name: 'Yahoo',       url: 'https://search.yahoo.com/search?p=%s',   suggest: 'ddg' },
  { id: 'perplexity', name: 'Perplexity',  url: 'https://www.perplexity.ai/search?q=%s',  suggest: 'ddg' }
];

/** AI providers the user can pick. `claude-web` needs no key (signs in on claude.ai); every other kind uses an API key. */
const AI_PRESETS = [
  { id: 'claude-web', kind: 'claude-web', label: 'Claude subscription (Pro / Max)', short: 'Claude', needsKey: false,
    note: 'Uses claude.ai inside the sidebar. Sign in with your Claude account — no API key needed.' },
  { id: 'anthropic',  kind: 'anthropic',  label: 'Claude API', vision: true,  short: 'Claude', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-5', needsKey: true,
    keyUrl: 'https://console.anthropic.com/settings/keys', models: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'] },
  { id: 'openai',     kind: 'openai',     label: 'OpenAI', vision: true,      short: 'ChatGPT', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true, keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'gemini',     kind: 'gemini',     label: 'Google Gemini', vision: true, short: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com', model: 'gemini-2.5-flash', needsKey: true, keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'openrouter', kind: 'openai',     label: 'OpenRouter', vision: true,  short: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', needsKey: true, keyUrl: 'https://openrouter.ai/keys' },
  { id: 'groq',       kind: 'openai',     label: 'Groq',        short: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', needsKey: true, keyUrl: 'https://console.groq.com/keys' },
  { id: 'mistral',    kind: 'openai',     label: 'Mistral',     short: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', needsKey: true, keyUrl: 'https://console.mistral.ai/api-keys' },
  { id: 'deepseek',   kind: 'openai',     label: 'DeepSeek',    short: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', needsKey: true, keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'xai',        kind: 'openai',     label: 'xAI', vision: true,         short: 'Grok', baseUrl: 'https://api.x.ai/v1', model: 'grok-3-mini', needsKey: true, keyUrl: 'https://console.x.ai' },
  { id: 'together',   kind: 'openai',     label: 'Together AI', short: 'Together', baseUrl: 'https://api.together.xyz/v1', model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', needsKey: true, keyUrl: 'https://api.together.ai/settings/api-keys' },
  { id: 'perplexity', kind: 'openai',     label: 'Perplexity',  short: 'Perplexity', baseUrl: 'https://api.perplexity.ai', model: 'sonar', needsKey: true, keyUrl: 'https://www.perplexity.ai/settings/api' },
  { id: 'ollama',     kind: 'openai',     label: 'Ollama (local)', short: 'Ollama', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2', needsKey: false },
  { id: 'lmstudio',   kind: 'openai',     label: 'LM Studio (local)', short: 'LM Studio', baseUrl: 'http://localhost:1234/v1', model: 'local-model', needsKey: false },
  { id: 'custom',     kind: 'openai',     label: 'Custom (OpenAI-compatible)', short: 'AI', baseUrl: '', model: '', needsKey: true,
    note: 'Any service that speaks the OpenAI chat API: paste its base URL, key and model name.' }
];

const DEFAULT_SETTINGS = {
  setupDone: false,
  searchEngine: 'ax',
  customEngines: [],
  quickLinks: [],
  appearance: {
    theme: 'dusk', accent: '', density: 'comfortable', tabLayout: 'top', radius: 10, uiScale: 100, font: 'geist',
    animations: true, bookmarksBar: 'newtab', customCSS: '', siteCSS: '',
    newTab: { greeting: true, clock: true, quickLinks: true, aiBox: true, notes: true, recent: true, name: '', background: 'axis', image: '' }
  },
  ai: {
    active: 'none', providers: {}, sidebarSide: 'right', sidebarWidth: 400, includePage: true, contextMenu: true,
    systemPrompt: '', temperature: 0.7, maxTokens: 4096,
    agent: { provider: '', approval: 'sensitive', maxSteps: 25, vision: 'auto' }
  },
  updates: { auto: true, download: true, beta: false, repo: '', lastCheck: 0 },
  notes: '',
  browsing: {
    startup: 'new', home: 'ax://newtab', blockAds: true, blockTrackers: true, httpsOnly: false, dnt: true,
    blockThirdPartyCookies: false, clearOnExit: false, spellcheck: true, suggestions: true, sleepMinutes: 30,
    askDownload: false, downloadDir: '', userAgent: '', defaultZoom: 0, hardwareAcceleration: true,
    permissions: { media: 'ask', geolocation: 'ask', notifications: 'ask', 'clipboard-read': 'ask', midi: 'block' }
  },
  extensions: [],
  session: { tabs: [] },
  window: { width: 1360, height: 860, maximized: false }
};

module.exports = { SEARCH_ENGINES, AI_PRESETS, DEFAULT_SETTINGS };
