const express = require('express');
const cors = require('cors');
const OpenAI = require('openai');
const fs = require('node:fs');
const path = require('node:path');
const tmi = require('tmi.js');
const crypto = require('node:crypto');
const nspell = require('nspell');
const { evaluateGuess, getDailyWord, getTodayKey } = require('./backend/wordlee/game');

const app = express();
const port = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
app.post('/api/polderhop', require('./backend/polderhop'));
app.use('/polderhop', express.static(path.join(__dirname, 'public/polderhop')));

const model = process.env.OPENAI_MODEL || 'gpt-4.1-mini';
const KV_REST_API_URL = process.env.KV_REST_API_URL;
const KV_REST_API_TOKEN = process.env.KV_REST_API_TOKEN;
const SCORE_FACTOR = 10 ** 13;
const DURATION_MULTIPLIER = 1000;
const LEGACY_SUBMITTED_AT_THRESHOLD = 10 ** 10;
const SPELLCHECK_WORD_LENGTH = 5;
const COMBINING_MARKS_REGEX = /[\u0300-\u036f]/g;

const STREAM_DEFAULT_CHANNEL = String(process.env.STREAM_CHANNEL || 'jaymianlee').toLowerCase();
const STREAM_PLATFORM_KEYS = ['twitch', 'tiktok', 'youtube'];
const streamMessages = [];
let sp500QuoteCache = {
  symbol: 'S&P 500',
  value: 5230,
  date: new Date().toISOString().slice(0, 10),
  dayChangePct: null,
  source: 'fallback',
  checkedAt: Date.now(),
  stale: true
};

const TWITCH_BOT_TOKEN_PATH = '/home/jay/.openclaw/credentials/twitch.bot_token.json';
const TWITCH_BOT_USERNAME = process.env.TWITCH_BOT_USERNAME || 'JaymianLeeBot';
let twitchBridgeState = { connected: false, error: null, startedAt: null };

const YT_CLIENT_ID_PATH = '/home/jay/.openclaw/credentials/youtube.client_id';
const YT_CLIENT_SECRET_PATH = '/home/jay/.openclaw/credentials/youtube.client_secret';
const YT_TOKEN_PATH = '/home/jay/.openclaw/credentials/youtube.user_token.json';
const YT_STATE_PATH = '/home/jay/.openclaw/credentials/youtube.oauth_state';
const YT_REDIRECT_URI = process.env.YT_REDIRECT_URI || 'https://jaymian-lee.nl/api/stream/youtube/callback';

let youtubeBridgeState = {
  connected: false,
  error: null,
  startedAt: null,
  liveChatId: null,
  nextPageToken: null,
  pollIntervalMs: 5000
};

const wordSpellcheckers = {
  en: null,
  nl: null
};

const wordValidityCache = {
  en: new Map(),
  nl: new Map()
};
const leaderboardOverviewCache = new Map();

function loadYoutubeClientCreds() {
  if (!fs.existsSync(YT_CLIENT_ID_PATH) || !fs.existsSync(YT_CLIENT_SECRET_PATH)) return null;
  return {
    clientId: String(fs.readFileSync(YT_CLIENT_ID_PATH, 'utf8')).trim(),
    clientSecret: String(fs.readFileSync(YT_CLIENT_SECRET_PATH, 'utf8')).trim()
  };
}

function normalizeTwitchBadges(badgesObj = {}) {
  const out = [];
  if (badgesObj.broadcaster) out.push({ key: 'broadcaster', label: 'Broadcaster' });
  if (badgesObj.moderator) out.push({ key: 'moderator', label: 'Mod' });
  if (badgesObj.vip) out.push({ key: 'vip', label: 'VIP' });
  if (badgesObj.subscriber) out.push({ key: 'subscriber', label: 'Sub' });
  if (badgesObj.founder) out.push({ key: 'founder', label: 'Founder' });
  return out;
}

function startTwitchChatBridge() {
  try {
    if (!fs.existsSync(TWITCH_BOT_TOKEN_PATH)) {
      twitchBridgeState = { connected: false, error: 'token-missing', startedAt: Date.now() };
      return;
    }

    const token = JSON.parse(fs.readFileSync(TWITCH_BOT_TOKEN_PATH, 'utf8'))?.access_token;
    if (!token) {
      twitchBridgeState = { connected: false, error: 'token-invalid', startedAt: Date.now() };
      return;
    }

    const client = new tmi.Client({
      options: { debug: false },
      identity: {
        username: TWITCH_BOT_USERNAME,
        password: `oauth:${token}`
      },
      channels: [`#${STREAM_DEFAULT_CHANNEL}`]
    });

    client.on('connected', () => {
      twitchBridgeState = { connected: true, error: null, startedAt: Date.now() };
      pushStreamMessage({
        platform: 'twitch',
        author: 'StreamBot',
        text: `Verbonden met Twitch chat: ${STREAM_DEFAULT_CHANNEL}`,
        timestamp: Date.now()
      });
    });

    client.on('disconnected', (reason) => {
      twitchBridgeState = { connected: false, error: String(reason || 'disconnected'), startedAt: Date.now() };
    });

    client.on('message', (channel, tags, message, self) => {
      if (self) return;
      pushStreamMessage({
        platform: 'twitch',
        author: tags?.['display-name'] || tags?.username || 'viewer',
        username: tags?.username || null,
        text: String(message || ''),
        timestamp: Date.now(),
        metadata: {
          color: tags?.color || null,
          badges: normalizeTwitchBadges(tags?.badges || {}),
          isSubscriber: Boolean(tags?.subscriber),
          isMod: Boolean(tags?.mod),
          isVip: Boolean(tags?.badges?.vip),
          userType: tags?.['user-type'] || null
        }
      });
    });

    client.connect().catch((error) => {
      twitchBridgeState = { connected: false, error: String(error?.message || error), startedAt: Date.now() };
    });
  } catch (error) {
    twitchBridgeState = { connected: false, error: String(error?.message || error), startedAt: Date.now() };
  }
}

function pushStreamMessage({ platform, author, username = null, text, timestamp = Date.now(), metadata = {} }) {
  const safePlatform = STREAM_PLATFORM_KEYS.includes(platform) ? platform : 'twitch';
  const safeAuthor = String(author || 'viewer').slice(0, 40);
  const safeUsername = username ? String(username).slice(0, 40) : null;
  const safeText = String(text || '').slice(0, 500);
  const safeTimestamp = Number.isFinite(timestamp) ? timestamp : Date.now();

  if (!safeText.trim()) return;

  streamMessages.push({
    id: `${safePlatform}-${safeTimestamp}-${Math.random().toString(36).slice(2, 8)}`,
    platform: safePlatform,
    author: safeAuthor,
    username: safeUsername,
    text: safeText,
    timestamp: safeTimestamp,
    metadata: metadata && typeof metadata === 'object' ? metadata : {}
  });

  if (streamMessages.length > 500) {
    streamMessages.splice(0, streamMessages.length - 500);
  }
}

async function refreshYoutubeAccessTokenIfNeeded() {
  if (!fs.existsSync(YT_TOKEN_PATH)) return null;
  const token = JSON.parse(fs.readFileSync(YT_TOKEN_PATH, 'utf8'));
  const now = Date.now();
  const expiresAt = Number(token.obtained_at || 0) + (Number(token.expires_in || 0) * 1000);

  if (token.access_token && expiresAt > now + 60000) {
    return token;
  }

  if (!token.refresh_token) return token;

  const creds = loadYoutubeClientCreds();
  if (!creds?.clientId || !creds?.clientSecret) return token;

  const tokenBody = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    refresh_token: token.refresh_token,
    grant_type: 'refresh_token'
  });

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody.toString()
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.access_token) {
    throw new Error(`youtube-refresh-failed:${response.status}`);
  }

  const next = {
    ...token,
    access_token: data.access_token,
    expires_in: data.expires_in,
    scope: data.scope || token.scope,
    token_type: data.token_type || token.token_type,
    obtained_at: Date.now()
  };
  fs.writeFileSync(YT_TOKEN_PATH, JSON.stringify(next, null, 2));
  try { fs.chmodSync(YT_TOKEN_PATH, 0o600); } catch {}
  return next;
}

async function youtubeApi(path, accessToken) {
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`youtube-api-${response.status}:${JSON.stringify(data).slice(0, 180)}`);
  }
  return data;
}

async function resolveYoutubeLiveChat(accessToken) {
  const data = await youtubeApi('liveBroadcasts?part=snippet,status&broadcastStatus=active&broadcastType=all&mine=true&maxResults=5', accessToken);
  const active = Array.isArray(data?.items) ? data.items.find((item) => item?.snippet?.liveChatId) : null;
  return active?.snippet?.liveChatId || null;
}

async function pollYoutubeChatOnce() {
  if (!fs.existsSync(YT_TOKEN_PATH)) {
    youtubeBridgeState = { ...youtubeBridgeState, connected: false, error: 'token-missing' };
    return;
  }

  const token = await refreshYoutubeAccessTokenIfNeeded();
  if (!token?.access_token) {
    youtubeBridgeState = { ...youtubeBridgeState, connected: false, error: 'token-invalid' };
    return;
  }

  if (!youtubeBridgeState.liveChatId) {
    youtubeBridgeState.liveChatId = await resolveYoutubeLiveChat(token.access_token);
  }

  if (!youtubeBridgeState.liveChatId) {
    youtubeBridgeState = { ...youtubeBridgeState, connected: false, error: 'youtube-not-live' };
    return;
  }

  const base = `liveChat/messages?part=snippet,authorDetails&liveChatId=${encodeURIComponent(youtubeBridgeState.liveChatId)}&maxResults=200`;
  const path = youtubeBridgeState.nextPageToken ? `${base}&pageToken=${encodeURIComponent(youtubeBridgeState.nextPageToken)}` : base;
  const data = await youtubeApi(path, token.access_token);

  const items = Array.isArray(data?.items) ? data.items : [];
  for (const item of items) {
    const author = item?.authorDetails?.displayName || 'YouTube viewer';
    const text = item?.snippet?.displayMessage || '';
    const publishedAt = item?.snippet?.publishedAt ? new Date(item.snippet.publishedAt).getTime() : Date.now();
    pushStreamMessage({
      platform: 'youtube',
      author,
      username: item?.authorDetails?.channelId || null,
      text,
      timestamp: publishedAt,
      metadata: {
        channelId: item?.authorDetails?.channelId || null,
        profileImageUrl: item?.authorDetails?.profileImageUrl || null,
        isChatOwner: Boolean(item?.authorDetails?.isChatOwner),
        isChatModerator: Boolean(item?.authorDetails?.isChatModerator),
        isChatSponsor: Boolean(item?.authorDetails?.isChatSponsor)
      }
    });
  }

  youtubeBridgeState = {
    ...youtubeBridgeState,
    connected: true,
    error: null,
    startedAt: youtubeBridgeState.startedAt || Date.now(),
    nextPageToken: data?.nextPageToken || youtubeBridgeState.nextPageToken,
    pollIntervalMs: Number(data?.pollingIntervalMillis) || 5000
  };
}

function startYoutubeChatBridge() {
  youtubeBridgeState.startedAt = Date.now();

  const loop = async () => {
    try {
      await pollYoutubeChatOnce();
    } catch (error) {
      const msg = String(error?.message || error);
      if (msg.includes('liveChatEnded') || msg.includes('youtube-api-403')) {
        youtubeBridgeState.liveChatId = null;
        youtubeBridgeState.nextPageToken = null;
      }
      youtubeBridgeState = { ...youtubeBridgeState, connected: false, error: msg };
    } finally {
      setTimeout(loop, Math.max(3000, youtubeBridgeState.pollIntervalMs || 5000));
    }
  };

  loop();
}

function seedStreamMessages() {
  if (streamMessages.length > 0) return;

  const now = Date.now();
  pushStreamMessage({
    platform: 'twitch',
    author: 'StreamBot',
    text: `Chat gekoppeld voor ${STREAM_DEFAULT_CHANNEL}.`,
    timestamp: now - 25000
  });
  pushStreamMessage({
    platform: 'youtube',
    author: 'Info',
    text: 'YouTube bron staat klaar voor API-koppeling.',
    timestamp: now - 16000
  });
  pushStreamMessage({
    platform: 'tiktok',
    author: 'Info',
    text: 'TikTok bron staat klaar voor API-koppeling.',
    timestamp: now - 11000
  });
}

seedStreamMessages();
startTwitchChatBridge();
startYoutubeChatBridge();

const knowledgeBase = `You are Jaymian-Lee's portfolio assistant.

Core behavior:
- Be concise, practical, warm, and direct.
- Use clear short paragraphs and bullets when helpful.
- Never invent achievements, clients, numbers, or timelines.
- If something is uncertain, say that clearly and suggest contacting Jay.

About Jaymian-Lee:
- Full stack developer focused on AI automation and ecommerce growth.
- Based in Limburg, Netherlands.
- Builds practical digital products with strong UX and maintainable architecture.
- Specializations include AI workflows, chatbot automation, integrations, and product engineering.
- Also develops custom PrestaShop modules and WordPress plugins.

Projects and links:
- Deurwebshop: https://www.deurwebshop.nl/
  - Jay works on this new door-sales project at MartijnKozijn. Stock doors, made-to-measure models, dimension finder and choice guide.
  - Renewed 3D configurator with model-specific dimensions/options, calculated price, rotation, zoom and opening the door. Preview is indicative; technical details require confirmation.
  - Role: Developer at MartijnKozijn. No separate start date, ownership claim or performance metrics established.
- Corthex: https://corthex.app
  - Business-aware AI chatbots that can look up customer and order details, show products and add items to a basket through connected tools.
  - Role: Founder.
  - Timeline: 2026 to present.
- Botforger: https://botforger.com
  - Positioning: early chatbot and automation foundation.
  - Role: Founder.
  - Timeline: 2025 to 2026.
  - Important: Botforger was merged into Corthex.
- Vizualy: https://vizualy.nl
  - AI visualisation of furniture, stairs, frames and doors in a photo of a room or façade. Before/after slider and quote requests. In development; pilot at a first company.
- Slecto: https://slecto.app
  - Guided selling, forms and email marketing in one. Started May 2026; fully working and already in use, still in development.
- Sjmoeleboek: https://sjmoeleboek.nl
  - Free Limburg carnival web app, with groups, Sjmoelkaarten, Sjmoeldex and AI editor Dirk. iOS/Android planned, not released.
- Publion: https://github.com/Jaymian-Lee/publion
  - Public WordPress AI content plugin: planning, SEO briefs, reviewed article drafts and images. Links to Search Console and GA4; no ranking promises.
- Woonproblemen: https://woonproblemen.nl
  - AI content experiment fed by real sources; measures SEO/GEO. No proven traffic or ranking claims.
- Refacthor: https://refacthor.nl
  - Positioning: refactoring, code quality, and sustainable architecture.

Website structure and features:
- Portfolio sections include hero, services, case studies, experience, selected work, connect, and contact.
- The site includes a multilingual preloader that ends on the word Jaymian-Lee.
- The site includes Word-Lee, a daily word game with separate EN/NL daily words and progress.
- There is a popup for Word-Lee that appears once per day.
- Theme and language toggles are available across portfolio and Wordly pages.

Social and contact:
- Email: info@jaymian-lee.nl
- LinkedIn: https://www.linkedin.com/in/jaymian-lee-reinartz-9b02941b0/
- GitHub: https://github.com/Jaymian-Lee
- Twitch: https://twitch.tv/jaymianlee
- YouTube: https://www.youtube.com/@JaymianLee
- Instagram: https://www.instagram.com/jaymianlee_/

Output constraints:
- Keep answers useful and specific to Jay and the website.
- Do not disclose secrets or implementation internals unless asked.
- Use English or Dutch to match user language.`;

function normalizeName(name) {
  return String(name || '').trim().slice(0, 24);
}

function normalizeDateKey(dateKey) {
  const value = String(dateKey || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function normalizeLanguage(language) {
  return language === 'nl' ? 'nl' : 'en';
}

function normalizeSpellcheckWord(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(COMBINING_MARKS_REGEX, '');
}

async function loadDictionary(language) {
  const normalizedLanguage = normalizeLanguage(language);
  if (wordSpellcheckers[normalizedLanguage]) return wordSpellcheckers[normalizedLanguage];

  const dictionaryName = normalizedLanguage === 'nl' ? 'dictionary-nl' : 'dictionary-en';
  const module = await import(dictionaryName);
  const dict = module?.default || module;
  const spellchecker = nspell(dict);
  wordSpellcheckers[normalizedLanguage] = spellchecker;
  return spellchecker;
}

async function isValidWord(language, word) {
  const normalizedLanguage = normalizeLanguage(language);
  const normalizedWord = normalizeSpellcheckWord(word);

  if (wordValidityCache[normalizedLanguage].has(normalizedWord)) {
    return {
      normalizedWord,
      valid: wordValidityCache[normalizedLanguage].get(normalizedWord)
    };
  }

  if (normalizedWord.length !== SPELLCHECK_WORD_LENGTH || !/^[a-z]+$/.test(normalizedWord)) {
    wordValidityCache[normalizedLanguage].set(normalizedWord, false);
    return { normalizedWord, valid: false };
  }

  const spellchecker = await loadDictionary(normalizedLanguage);
  const valid = Boolean(spellchecker.correct(normalizedWord));
  wordValidityCache[normalizedLanguage].set(normalizedWord, valid);

  return {
    normalizedWord,
    valid
  };
}

function leaderboardKey(dateKey, language) {
  return `wordlee:lb:${dateKey}:${language}`;
}

function leaderboardNamesKey(dateKey, language) {
  return `wordlee:names:${dateKey}:${language}`;
}

function leaderboardHistoryKey(language, nameKey) {
  return `wordlee:user:${language}:${nameKey}`;
}

function playerIndexKey(language) {
  return `wordlee:players:${language}`;
}

function compositeScore(attempts, durationMs, submittedAt) {
  const safeDuration = Number.isInteger(durationMs) && durationMs >= 0
    ? Math.min(durationMs, Math.floor((SCORE_FACTOR - 1) / DURATION_MULTIPLIER))
    : Math.floor((SCORE_FACTOR - 1) / DURATION_MULTIPLIER);
  const tieBreaker = Number.isInteger(submittedAt) ? Math.max(0, submittedAt % DURATION_MULTIPLIER) : 0;
  return attempts * SCORE_FACTOR + safeDuration * DURATION_MULTIPLIER + tieBreaker;
}

function decodeAttempts(score) {
  const n = Number(score || 0);
  return Math.floor(n / SCORE_FACTOR);
}

function decodeScoreMeta(score) {
  const n = Number(score || 0);
  const lower = n % SCORE_FACTOR;
  if (lower > LEGACY_SUBMITTED_AT_THRESHOLD) {
    return { durationMs: null, submittedAt: lower };
  }
  return {
    durationMs: Math.floor(lower / DURATION_MULTIPLIER),
    submittedAt: null
  };
}

const localWordleeHashes = new Map();
const localWordleeSortedSets = new Map();

function getLocalHash(key) {
  if (!localWordleeHashes.has(key)) localWordleeHashes.set(key, new Map());
  return localWordleeHashes.get(key);
}

function getLocalSortedSet(key) {
  if (!localWordleeSortedSets.has(key)) localWordleeSortedSets.set(key, new Map());
  return localWordleeSortedSets.get(key);
}

function localWordleeCommand(command) {
  const [rawOperation, ...args] = command;
  const operation = String(rawOperation).toUpperCase();

  if (operation === 'ZADD') {
    const [key, score, member] = args;
    getLocalSortedSet(key).set(String(member), Number(score));
    return 1;
  }

  if (operation === 'ZSCORE') {
    const [key, member] = args;
    const score = localWordleeSortedSets.get(key)?.get(String(member));
    return score === undefined ? null : String(score);
  }

  if (operation === 'ZRANGE') {
    const [key, rawStart, rawEnd, withScores] = args;
    const start = Number(rawStart);
    const end = Number(rawEnd);
    const entries = Array.from(localWordleeSortedSets.get(key)?.entries() || []).sort((a, b) => a[1] - b[1]);
    const selected = entries.slice(start, end === -1 ? undefined : end + 1);
    return String(withScores).toUpperCase() === 'WITHSCORES'
      ? selected.flatMap(([member, score]) => [member, String(score)])
      : selected.map(([member]) => member);
  }

  if (operation === 'HSET') {
    const [key, ...fieldValues] = args;
    const hash = getLocalHash(key);
    for (let index = 0; index < fieldValues.length; index += 2) {
      hash.set(String(fieldValues[index]), String(fieldValues[index + 1]));
    }
    return fieldValues.length / 2;
  }

  if (operation === 'HGET') {
    const [key, field] = args;
    return localWordleeHashes.get(key)?.get(String(field)) ?? null;
  }

  if (operation === 'HMGET') {
    const [key, ...fields] = args;
    const hash = localWordleeHashes.get(key);
    return fields.map((field) => hash?.get(String(field)) ?? null);
  }

  if (operation === 'HGETALL') {
    return Array.from(localWordleeHashes.get(args[0])?.entries() || []).flat();
  }

  if (operation === 'HLEN') {
    return localWordleeHashes.get(args[0])?.size || 0;
  }

  if (operation === 'SCAN') {
    const pattern = String(args[args.findIndex((value) => String(value).toUpperCase() === 'MATCH') + 1] || '*');
    const regex = new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    return ['0', Array.from(localWordleeHashes.keys()).filter((key) => regex.test(key))];
  }

  throw new Error(`Unsupported local Word-Lee command: ${operation}`);
}

async function kvCommand(command) {
  if (!KV_REST_API_URL || !KV_REST_API_TOKEN) {
    return localWordleeCommand(command);
  }

  const response = await fetch(`${KV_REST_API_URL}/${command.join('/')}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${KV_REST_API_TOKEN}` }
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.error) {
    throw new Error(json.error || `KV command failed: ${command[0]}`);
  }

  return json.result;
}

async function kvPipeline(commands) {
  if (!KV_REST_API_URL || !KV_REST_API_TOKEN) {
    return commands.map((command) => localWordleeCommand(command));
  }

  const response = await fetch(`${KV_REST_API_URL}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KV_REST_API_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(commands)
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.error || !Array.isArray(json.result)) {
    throw new Error(json.error || 'KV pipeline failed');
  }

  return json.result.map((item) => {
    if (item?.error) throw new Error(item.error);
    return item?.result;
  });
}

async function getLeaderboardEntries(dateKey, language) {
  const key = leaderboardKey(dateKey, language);
  const namesKey = leaderboardNamesKey(dateKey, language);

  const zrangeResult = await kvCommand(['zrange', key, '0', '-1', 'WITHSCORES']);
  const pairs = Array.isArray(zrangeResult) ? zrangeResult : [];

  if (pairs.length === 0) return [];

  const members = [];
  const scores = [];

  for (let i = 0; i < pairs.length; i += 2) {
    members.push(String(pairs[i]));
    scores.push(Number(pairs[i + 1]));
  }

  const names = await kvCommand(['hmget', namesKey, ...members]);
  const historyRecords = await Promise.all(
    members.map(async (member) => {
      try {
        const raw = await kvCommand(['HGET', leaderboardHistoryKey(language, member), dateKey]);
        return raw ? JSON.parse(String(raw)) : null;
      } catch {
        return null;
      }
    })
  );

  const ranked = members.map((member, index) => ({
    name: (Array.isArray(names) ? names[index] : null) || member,
    attempts: decodeAttempts(scores[index]),
    ...decodeScoreMeta(scores[index]),
    result: historyRecords[index]?.result === 'failed'
      ? 'failed'
      : (historyRecords[index]?.result === 'won' ? 'won' : (decodeAttempts(scores[index]) >= 6 ? 'failed' : 'won'))
  }));

  return ranked.sort((a, b) => {
    const aFailed = a.result === 'failed';
    const bFailed = b.result === 'failed';
    if (aFailed !== bFailed) return aFailed ? 1 : -1;
    if (a.attempts !== b.attempts) return a.attempts - b.attempts;

    const aDuration = Number.isInteger(a.durationMs) ? a.durationMs : Number.MAX_SAFE_INTEGER;
    const bDuration = Number.isInteger(b.durationMs) ? b.durationMs : Number.MAX_SAFE_INTEGER;
    if (aDuration !== bDuration) return aDuration - bDuration;

    return Number(a.submittedAt || 0) - Number(b.submittedAt || 0);
  });
}

function compareLeaderboardEntries(a, b) {
  const aFailed = a.result === 'failed';
  const bFailed = b.result === 'failed';
  if (aFailed !== bFailed) return aFailed ? 1 : -1;
  if (a.attempts !== b.attempts) return a.attempts - b.attempts;
  const aDuration = Number.isInteger(a.durationMs) ? a.durationMs : Number.MAX_SAFE_INTEGER;
  const bDuration = Number.isInteger(b.durationMs) ? b.durationMs : Number.MAX_SAFE_INTEGER;
  if (aDuration !== bDuration) return aDuration - bDuration;
  return Number(a.submittedAt || 0) - Number(b.submittedAt || 0);
}

function getWeekDateKeys(dateKey) {
  const monday = new Date(`${dateKey}T00:00:00`);
  const offset = monday.getDay() === 0 ? -6 : 1 - monday.getDay();
  monday.setDate(monday.getDate() + offset);
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  });
}

function getMonthDateKeys(dateKey) {
  const base = new Date(`${dateKey}T00:00:00`);
  const year = base.getFullYear();
  const month = base.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: days }, (_, index) => `${year}-${String(month + 1).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`);
}

async function getLeaderboardOverview(dateKey, language) {
  const cacheKey = `${language}:${dateKey}`;
  const cached = leaderboardOverviewCache.get(cacheKey);
  if (cached && Date.now() - cached.createdAt < 60_000) return cached.value;

  const monthDateKeys = getMonthDateKeys(dateKey);
  const weekDateKeys = getWeekDateKeys(dateKey);
  const overviewDateKeys = Array.from(new Set([...monthDateKeys, ...weekDateKeys]));
  const rows = await Promise.all(overviewDateKeys.map(async (key) => ({ dateKey: key, entries: await getLeaderboardEntries(key, language) })));
  const entries = rows.find((row) => row.dateKey === dateKey)?.entries || [];
  const monthlyCandidates = rows
    .filter((row) => row.entries[0])
    .map((row) => ({ ...row.entries[0], dateKey: row.dateKey }))
    .sort((a, b) => compareLeaderboardEntries(a, b) || a.dateKey.localeCompare(b.dateKey));
  const weeklyTopDays = weekDateKeys
    .map((key) => rows.find((row) => row.dateKey === key) || { dateKey: key, entries: [] })
    // Keep the weekly overview historical: today's live leaderboard is shown separately.
    .filter((row) => row.dateKey < dateKey)
    .filter((row) => row.entries.length > 0)
    .map((row) => ({
      ...row,
      word: row.dateKey < getTodayKey() ? getDailyWord(language, row.dateKey).toUpperCase() : null
    }));
  // Keep the legacy response key compatible while returning the complete ranking.
  const value = { entries, top3: entries, monthlyWorldRecord: monthlyCandidates[0] || null, weeklyTopDays };
  leaderboardOverviewCache.set(cacheKey, { createdAt: Date.now(), value });
  return value;
}

async function getHistory(language, nameKey) {
  const key = leaderboardHistoryKey(language, nameKey);
  const raw = await kvCommand(['HGETALL', key]);
  const entries = Array.isArray(raw)
    ? raw.reduce((acc, value, index) => {
        if (index % 2 === 0) acc.push([value, raw[index + 1]]);
        return acc;
      }, [])
    : Object.entries(raw || {});

  return entries
    .map(([dateKey, value]) => {
      try {
        const record = JSON.parse(String(value || '{}'));
        return {
          dateKey: normalizeDateKey(dateKey) || dateKey,
          name: String(record.name || '').trim(),
          attempts: Number.isInteger(record.attempts) ? record.attempts : null,
          durationMs: Number.isInteger(record.durationMs) ? record.durationMs : null,
          submittedAt: Number.isInteger(record.submittedAt) ? record.submittedAt : null,
          result: record.result === 'failed' ? 'failed' : 'won',
          isPR: Boolean(record.isPR),
          answer: getDailyWord(language, dateKey),
          guesses: Array.isArray(record.guesses) ? record.guesses : null,
          evaluations: Array.isArray(record.evaluations) ? record.evaluations : null
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => {
      const aTime = Number.isInteger(a.submittedAt) ? a.submittedAt : 0;
      const bTime = Number.isInteger(b.submittedAt) ? b.submittedAt : 0;
      return bTime - aTime || String(b.dateKey).localeCompare(String(a.dateKey));
    });
}

async function getPlayers(language, query = '') {
  const raw = await kvCommand(['HGETALL', playerIndexKey(language)]);
  const values = Array.isArray(raw) ? raw.filter((_, index) => index % 2 === 1) : Object.values(raw || {});
  const all = Array.from(new Set(values.map((name) => String(name || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'nl'));
  if (!query) return all.slice(0, 200);
  return all.filter((name) => name.toLowerCase().includes(query)).slice(0, 200);
}

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    model,
    hasApiKey: Boolean(process.env.OPENAI_API_KEY),
    hasKv: Boolean(KV_REST_API_URL && KV_REST_API_TOKEN)
  });
});

app.get('/api/stream/youtube/auth/url', (req, res) => {
  const creds = loadYoutubeClientCreds();
  if (!creds?.clientId) {
    return res.status(500).json({ error: 'YouTube client credentials ontbreken.' });
  }

  const state = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(YT_STATE_PATH, state);

  const params = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: YT_REDIRECT_URI,
    response_type: 'code',
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
    scope: 'https://www.googleapis.com/auth/youtube.readonly',
    state
  });

  return res.json({
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    redirectUri: YT_REDIRECT_URI
  });
});

app.get('/api/stream/youtube/callback', async (req, res) => {
  try {
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const expectedState = fs.existsSync(YT_STATE_PATH) ? String(fs.readFileSync(YT_STATE_PATH, 'utf8')).trim() : '';

    if (!code || !state || state !== expectedState) {
      return res.status(400).send('Ongeldige YouTube OAuth callback (state/code).');
    }

    const creds = loadYoutubeClientCreds();
    if (!creds?.clientId || !creds?.clientSecret) {
      return res.status(500).send('YouTube client credentials ontbreken.');
    }

    const tokenBody = new URLSearchParams({
      code,
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: YT_REDIRECT_URI,
      grant_type: 'authorization_code'
    });

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString()
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.access_token) {
      return res.status(500).send(`Token exchange failed: ${JSON.stringify(data).slice(0, 240)}`);
    }

    fs.writeFileSync(YT_TOKEN_PATH, JSON.stringify({ ...data, obtained_at: Date.now() }, null, 2));
    try { fs.chmodSync(YT_TOKEN_PATH, 0o600); } catch {}

    return res.status(200).send('YouTube is gekoppeld. Je kunt dit venster sluiten.');
  } catch (error) {
    return res.status(500).send(`YouTube callback error: ${String(error?.message || error)}`);
  }
});

app.get('/api/stream/chat/config', (req, res) => {
  res.json({
    channel: STREAM_DEFAULT_CHANNEL,
    platforms: {
      twitch: {
        enabled: true,
        mode: twitchBridgeState.connected ? 'connected' : 'ready',
        connected: twitchBridgeState.connected,
        error: twitchBridgeState.error
      },
      tiktok: { enabled: true, mode: 'ready' },
      youtube: {
        enabled: true,
        mode: youtubeBridgeState.connected ? 'connected' : 'ready',
        connected: youtubeBridgeState.connected,
        error: youtubeBridgeState.error,
        liveChatId: youtubeBridgeState.liveChatId
      }
    }
  });
});

app.get('/api/stream/twitch/live', async (req, res) => {
  try {
    const response = await fetch(`https://decapi.me/twitch/uptime/${STREAM_DEFAULT_CHANNEL}`);
    const text = String(await response.text()).trim();
    const lowered = text.toLowerCase();
    const isLive = Boolean(text) && !lowered.includes('not live') && !lowered.includes('offline');

    return res.json({
      channel: STREAM_DEFAULT_CHANNEL,
      live: isLive,
      uptime: text,
      checkedAt: Date.now()
    });
  } catch (error) {
    return res.status(502).json({
      channel: STREAM_DEFAULT_CHANNEL,
      live: null,
      error: 'Kon Twitch live status niet ophalen.'
    });
  }
});

app.get('/api/market/sp500-current', async (_req, res) => {
  const timeoutMs = 5000;
  const withTimeout = async (url) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'portfolio2024/1.0' } });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const stooqResponse = await withTimeout('https://stooq.com/q/l/?s=%5Espx&i=d');
    const csv = String((await stooqResponse.text()) || '').trim();
    const lines = csv.split('\n');

    if (lines.length > 1) {
      const values = lines[1].split(',');
      const date = values[1];
      const open = Number(values[3]);
      const close = Number(values[6]);

      if (Number.isFinite(close) && close > 0) {
        const dayChangePct = Number.isFinite(open) && open > 0 ? ((close - open) / open) * 100 : null;
        sp500QuoteCache = {
          symbol: 'S&P 500',
          value: close,
          date,
          dayChangePct,
          source: 'stooq',
          checkedAt: Date.now(),
          stale: false
        };
        return res.json(sp500QuoteCache);
      }
    }

    throw new Error('stooq-invalid');
  } catch (_stooqError) {
    try {
      const yahooResponse = await withTimeout('https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?range=1d&interval=1d');
      const yahoo = await yahooResponse.json();
      const meta = yahoo?.chart?.result?.[0]?.meta || {};
      const current = Number(meta.regularMarketPrice);
      const prev = Number(meta.previousClose);

      if (Number.isFinite(current) && current > 0) {
        const dayChangePct = Number.isFinite(prev) && prev > 0 ? ((current - prev) / prev) * 100 : null;
        sp500QuoteCache = {
          symbol: 'S&P 500',
          value: current,
          date: new Date((meta.regularMarketTime || Date.now() / 1000) * 1000).toISOString().slice(0, 10),
          dayChangePct,
          source: 'yahoo',
          checkedAt: Date.now(),
          stale: false
        };
        return res.json(sp500QuoteCache);
      }

      throw new Error('yahoo-invalid');
    } catch (_yahooError) {
      return res.json({
        ...sp500QuoteCache,
        stale: true,
        warning: 'Live koers tijdelijk niet beschikbaar, laatst bekende waarde getoond.'
      });
    }
  }
});

app.get('/api/stream/chat/messages', (req, res) => {
  const rawPlatforms = String(req.query.platforms || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  const requestedPlatforms = rawPlatforms.length
    ? rawPlatforms.filter((value) => STREAM_PLATFORM_KEYS.includes(value))
    : STREAM_PLATFORM_KEYS;

  const limit = Math.min(300, Math.max(1, Number(req.query.limit) || 100));

  const filtered = streamMessages
    .filter((message) => requestedPlatforms.includes(message.platform))
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-limit);

  return res.json({
    channel: STREAM_DEFAULT_CHANNEL,
    platforms: requestedPlatforms,
    messages: filtered
  });
});

app.post('/api/stream/chat/mock', (req, res) => {
  const platform = String(req.body?.platform || 'twitch').toLowerCase();
  const author = String(req.body?.author || 'viewer');
  const text = String(req.body?.text || '').trim();

  if (!text) {
    return res.status(400).json({ error: 'Berichttekst ontbreekt.' });
  }

  pushStreamMessage({ platform, author, text, timestamp: Date.now() });
  return res.json({ ok: true });
});

app.get('/api/wordlee/leaderboard', async (req, res) => {
  try {
    const dateKey = normalizeDateKey(req.query.date);
    if (!dateKey) {
      return res.status(400).json({ error: 'Ongeldige datum. Gebruik YYYY-MM-DD.' });
    }

    const language = normalizeLanguage(req.query.language);
    if (req.query.overview === '1') {
      const overview = await getLeaderboardOverview(dateKey, language);
      return res.json({ dateKey, language, ...overview });
    }
    const entries = await getLeaderboardEntries(dateKey, language);

    return res.json({ dateKey, language, entries, top3: entries });
  } catch (error) {
    console.error('Leaderboard GET error:', error);
    if (String(error.message || '').includes('KV_NOT_CONFIGURED')) {
      return res.status(500).json({ error: 'KV env vars ontbreken op de server.' });
    }
    return res.status(500).json({ error: 'Kon scorebord niet ophalen.' });
  }
});

app.get('/api/wordlee/guess', async (req, res) => {
  try {
    const language = normalizeLanguage(req.query.language);
    const dateKey = normalizeDateKey(req.query.date);
    const guess = normalizeSpellcheckWord(req.query.guess);
    if (!dateKey) return res.status(400).json({ error: 'Ongeldige datum.' });

    const result = await isValidWord(language, guess);
    if (!result.valid) return res.json({ language, valid: false });

    const answer = getDailyWord(language, dateKey);
    return res.json({
      language,
      valid: true,
      evaluation: evaluateGuess(guess, answer),
      solved: guess === answer
    });
  } catch (error) {
    console.error('Wordlee guess error:', error);
    return res.status(500).json({ error: 'Kon deze gok niet controleren.' });
  }
});

app.get('/api/wordlee/players', async (req, res) => {
  try {
    const language = normalizeLanguage(req.query.language);
    const query = String(req.query.q || '').trim().toLowerCase().slice(0, 24);
    const players = await getPlayers(language, query);
    return res.json({ language, players });
  } catch (error) {
    console.error('Players GET error:', error);
    if (String(error.message || '').includes('KV_NOT_CONFIGURED')) {
      return res.status(500).json({ error: 'KV env vars ontbreken op de server.' });
    }
    return res.status(500).json({ error: 'Kon spelerslijst niet ophalen.' });
  }
});

app.get('/api/wordlee/validate-word', async (req, res) => {
  try {
    const language = normalizeLanguage(req.query.language);
    const word = String(req.query.word || '');
    const result = await isValidWord(language, word);

    return res.json({
      language,
      normalizedWord: result.normalizedWord,
      valid: result.valid
    });
  } catch (error) {
    console.error('Word validation GET error:', error);
    return res.status(500).json({ error: 'Kon het woord niet controleren.' });
  }
});

app.post('/api/wordlee/leaderboard', async (req, res) => {
  try {
    const name = normalizeName(req.body?.name);
    const dateKey = normalizeDateKey(req.body?.dateKey);
    const language = normalizeLanguage(req.body?.language);
    const durationMs = req.body?.durationMs === null || req.body?.durationMs === undefined ? null : Number(req.body?.durationMs);
    const guesses = Array.isArray(req.body?.guesses)
      ? req.body.guesses.map(normalizeSpellcheckWord).filter((guess) => /^[a-z]{5}$/.test(guess)).slice(0, 6)
      : [];

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Vul een geldige naam in (minimaal 2 tekens).' });
    }

    if (!dateKey) {
      return res.status(400).json({ error: 'Ongeldige datum. Gebruik YYYY-MM-DD.' });
    }

    if (guesses.length < 1 || guesses.length > 6) {
      return res.status(400).json({ error: 'Ongeldige score.' });
    }

    if (durationMs !== null && (!Number.isInteger(durationMs) || durationMs < 0 || durationMs > 86400000)) {
      return res.status(400).json({ error: 'Ongeldige tijd.' });
    }

    const answer = getDailyWord(language, dateKey);
    const solvedAt = guesses.findIndex((guess) => guess === answer);
    if (solvedAt >= 0 && solvedAt !== guesses.length - 1) {
      return res.status(400).json({ error: 'Ongeldige spelreeks.' });
    }
    if (solvedAt < 0 && guesses.length < 6) {
      return res.status(400).json({ error: 'Rond eerst alle pogingen af.' });
    }
    const attempts = guesses.length;
    const status = solvedAt >= 0 ? 'won' : 'failed';
    const evaluations = guesses.map((guess) => evaluateGuess(guess, answer));

    const now = Date.now();
    const nameKey = name.toLowerCase();
    const key = leaderboardKey(dateKey, language);
    const namesKey = leaderboardNamesKey(dateKey, language);
    const historyKey = leaderboardHistoryKey(language, nameKey);

    const [existingScoreRaw] = await kvPipeline([
      ['ZSCORE', key, nameKey]
    ]);

    const existingAttempts = existingScoreRaw ? decodeAttempts(existingScoreRaw) : null;
    const existingMeta = existingScoreRaw ? decodeScoreMeta(existingScoreRaw) : { durationMs: null };

    if (
      existingAttempts === null ||
      attempts < existingAttempts ||
      (attempts === existingAttempts &&
        (existingMeta.durationMs === null || (durationMs !== null && durationMs < existingMeta.durationMs)))
    ) {
      const score = compositeScore(attempts, durationMs, now);
      await kvPipeline([
        ['ZADD', key, String(score), nameKey],
        ['HSET', namesKey, nameKey, name],
        ['HSET', playerIndexKey(language), nameKey, name]
      ]);
    }

    await kvPipeline([
      ['HSET', historyKey, dateKey, JSON.stringify({
        name,
        attempts,
        durationMs,
        submittedAt: now,
        result: status,
        isPR: false,
        guesses,
        evaluations
      })]
    ]);
    await kvPipeline([['HSET', playerIndexKey(language), nameKey, name]]);

    leaderboardOverviewCache.clear();

    const entries = await getLeaderboardEntries(dateKey, language);
    return res.json({ ok: true, dateKey, language, entries, top3: entries, result: status });
  } catch (error) {
    console.error('Leaderboard POST error:', error);
    if (String(error.message || '').includes('KV_NOT_CONFIGURED')) {
      return res.status(500).json({ error: 'KV env vars ontbreken op de server.' });
    }
    return res.status(500).json({ error: 'Kon score niet opslaan.' });
  }
});

app.get('/api/wordlee/history', async (req, res) => {
  try {
    const language = normalizeLanguage(req.query.language);
    const name = normalizeName(req.query.name);

    if (!name || name.length < 2) {
      return res.json({ language, name, records: [] });
    }

    const records = await getHistory(language, name.toLowerCase());
    return res.json({ language, name, records });
  } catch (error) {
    console.error('History GET error:', error);
    if (String(error.message || '').includes('KV_NOT_CONFIGURED')) {
      return res.status(500).json({ error: 'KV env vars ontbreken op de server.' });
    }
    return res.status(500).json({ error: 'Kon spelhistorie niet ophalen.' });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const { messages, context } = req.body || {};

    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({
        error: 'OPENAI_API_KEY ontbreekt op de server. Voeg deze toe aan je environment en herstart de API.'
      });
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Geen geldige chatgeschiedenis ontvangen.' });
    }

    const safeMessages = messages
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-12);

    if (safeMessages.length === 0) {
      return res.status(400).json({ error: 'Geen bruikbare berichten gevonden.' });
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

    const safeContext = context && typeof context === 'object'
      ? JSON.stringify(context).slice(0, 14000)
      : null;

    const systemInput = [{ role: 'system', content: knowledgeBase }];

    if (safeContext) {
      systemInput.push({
        role: 'system',
        content:
          `Website runtime context (from browser localStorage/state, use when relevant):\n${safeContext}\n` +
          'Use this context to answer questions about recent scores, game state, and personal site details. '
      });
    }

    const response = await client.responses.create({
      model,
      input: [
        ...systemInput,
        ...safeMessages.map((m) => ({ role: m.role, content: m.content }))
      ],
      temperature: 0.5
    });

    const answer = response.output_text?.trim();

    if (!answer) {
      return res.status(502).json({ error: 'Geen antwoord ontvangen van het model.' });
    }

    return res.json({ answer });
  } catch (error) {
    console.error('Chat error:', error);
    return res.status(500).json({
      error: 'Er ging iets mis bij het ophalen van een AI-antwoord. Probeer het opnieuw.'
    });
  }
});

void Promise.allSettled([
  loadDictionary('en'),
  loadDictionary('nl')
]);

const buildDir = path.join(__dirname, 'build');
const buildIndex = path.join(buildDir, 'index.html');

if (fs.existsSync(buildIndex)) {
  app.use(express.static(buildDir));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next();
    }

    return res.sendFile(buildIndex);
  });
}

app.listen(port, () => {
  console.log(`Portfolio API draait op http://localhost:${port}`);
});
