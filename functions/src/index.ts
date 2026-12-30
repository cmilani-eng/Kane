/**
 * Kane Cloud Functions entry point.
 *
 * satsTutor — the SATs Quest "Ask Owl" proxy to OpenRouter. The OpenRouter API key lives only
 * in Secret Manager (OPENROUTER_API_KEY) and is never sent to the browser. Every call must be
 * signed in, is checked by tutorCore, counted against a per-child and an account-wide daily cap in a
 * transaction (LLM_CALLS_PER_DAY, shared with chessBot), cached by question + wrong answer, and validated before it is returned.
 *
 * chessBot — the Chess Masters talking bot: a sarcastic-but-kind rival persona that comments on
 * the game and answers chat. Same OpenRouter key and the same sign-in, daily-cap and validation
 * approach as satsTutor, with its own counters (chessLlmUsage). See chessBot/chessBotCore.ts.
 *
 * turnCredentials — short-lived TURN relay credentials for Kane's two-player matches, so two
 * browsers that cannot reach each other directly still get a fast link. The Cloudflare TURN
 * key lives only in Secret Manager (TURN_KEY_ID, TURN_KEY_API_TOKEN). Sign-in required
 * (the lobby's guest sign-in is enough). See turn/turnCore.ts and docs/multiplayer.md.
 *   firebase functions:secrets:set TURN_KEY_ID
 *   firebase functions:secrets:set TURN_KEY_API_TOKEN
 *   firebase deploy --only functions:turnCredentials
 *
 * Deploy (needs the Blaze plan):
 *   firebase functions:secrets:set OPENROUTER_API_KEY
 *   firebase deploy --only functions:satsTutor,functions:chessBot
 * Then set SATS_LLM_TUTOR_ENABLED in src/games/sats-quest/satsTutor.ts and
 * CHESS_LLM_BOT_ENABLED in src/games/chess-masters/chessBotLlm.ts to true.
 * Optional: a Firestore TTL policy on `expireAt` for satsLlmUsage, satsLlmCache and chessLlmUsage.
 */
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { defineInt, defineSecret, defineString } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  BOT_LIMITS,
  buildBotMessages,
  looksPersonal,
  parseBotReply,
  validateBotRequest,
} from './chessBot/chessBotCore.js';
import {
  buildMessages,
  cacheKey,
  callChatModel,
  openRouterModel,
  dayKey,
  DEFAULT_MODEL,
  FREE_CALLS_PER_DAY,
  parseTutorReply,
  readCached,
  TUTOR_LIMITS,
  usageDecision,
  validateTutorRequest,
  type UsageDecision,
  type UsageShares,
} from './satsTutor/tutorCore.js';

import { requestIceServers, TURN_TTL_SECONDS } from './turn/turnCore.js';

initializeApp();

const OPENROUTER_API_KEY = defineSecret('OPENROUTER_API_KEY');
const SATS_TUTOR_MODEL = defineString('SATS_TUTOR_MODEL', { default: DEFAULT_MODEL });
const CHESS_BOT_MODEL = defineString('CHESS_BOT_MODEL', { default: DEFAULT_MODEL });

// Calls a day the OpenRouter account allows. Raise it to 1000 once $10 of credit has been bought.
const LLM_CALLS_PER_DAY = defineInt('LLM_CALLS_PER_DAY', { default: FREE_CALLS_PER_DAY });

const TURN_KEY_ID = defineSecret('TURN_KEY_ID');
const TURN_KEY_API_TOKEN = defineSecret('TURN_KEY_API_TOKEN');

const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_DAYS = 30;

/** Count one model call for this child, or say why not. Both games spend the same OpenRouter account. */
async function takeCall(
  uid: string,
  game: 'satsLlmUsage' | 'chessLlmUsage',
  shares: UsageShares,
  now: number,
): Promise<UsageDecision> {
  const db = getFirestore();
  const day = dayKey(now);
  const expireAt = Timestamp.fromMillis(now + 2 * DAY_MS);
  const other = game === 'satsLlmUsage' ? 'chessLlmUsage' : 'satsLlmUsage';
  const userRef = db.collection(game).doc(`${uid}_${day}`);
  const gameRef = db.collection(game).doc(`global_${day}`);
  const otherRef = db.collection(other).doc(`global_${day}`);
  return db.runTransaction(async (tx) => {
    const [user, own, rest] = (await tx.getAll(userRef, gameRef, otherRef)).map((snap) => Number(snap.get('count') ?? 0));
    const verdict = usageDecision({ user, game: own, account: own + rest }, LLM_CALLS_PER_DAY.value(), shares);
    if (verdict === 'ok') {
      tx.set(userRef, { count: FieldValue.increment(1), day, expireAt }, { merge: true });
      tx.set(gameRef, { count: FieldValue.increment(1), day, expireAt }, { merge: true });
    }
    return verdict;
  });
}

export const satsTutor = onCall(
  {
    region: 'europe-west2',
    secrets: [OPENROUTER_API_KEY],
    timeoutSeconds: 20,
    memory: '256MiB',
    maxInstances: 3,
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in to ask Owl.');

    const checked = validateTutorRequest(request.data);
    if (!checked.ok) throw new HttpsError('invalid-argument', checked.reason);
    const req = checked.value;

    const db = getFirestore();
    const cacheRef = db.collection('satsLlmCache').doc(cacheKey(req));
    const cachedSnap = await cacheRef.get();
    const cached = cachedSnap.exists ? readCached(cachedSnap.data(), req) : null;
    if (cached) return { ...cached, cached: true };

    const now = Date.now();
    const decision = await takeCall(uid, 'satsLlmUsage', TUTOR_LIMITS, now);
    if (decision !== 'ok') {
      throw new HttpsError('resource-exhausted', 'Owl has answered lots of questions today. Use the worked steps instead.');
    }

    let content: string;
    try {
      content = await callChatModel({
        fetchImpl: fetch,
        apiKey: OPENROUTER_API_KEY.value(),
        model: openRouterModel(SATS_TUTOR_MODEL.value()),
        messages: buildMessages(req),
        timeoutMs: TUTOR_LIMITS.timeoutMs,
        maxTokens: TUTOR_LIMITS.maxOutputTokens,
      });
    } catch (err) {
      console.warn('satsTutor upstream failed', err instanceof Error ? err.message : err);
      throw new HttpsError('unavailable', 'Owl is resting. Use the worked steps instead.');
    }

    const reply = parseTutorReply(content, req);
    if (!reply.ok) {
      console.warn('satsTutor rejected a reply', reply.reason);
      throw new HttpsError('unavailable', 'Owl could not explain that one. Use the worked steps instead.');
    }

    await cacheRef.set({ ...reply.value, createdAtMs: now, expireAt: Timestamp.fromMillis(now + CACHE_DAYS * DAY_MS) });
    return { ...reply.value, cached: false };
  },
);

export const chessBot = onCall(
  {
    region: 'europe-west2',
    secrets: [OPENROUTER_API_KEY],
    timeoutSeconds: 15,
    memory: '256MiB',
    maxInstances: 3,
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in to chat with the bot.');

    const checked = validateBotRequest(request.data);
    if (!checked.ok) throw new HttpsError('invalid-argument', checked.reason);
    const req = checked.value;

    // Anything that looks personal never reaches the model, and does not use up the daily cap.
    if (req.event === 'chat' && looksPersonal(req.text)) return { privacy: true };

    const decision = await takeCall(uid, 'chessLlmUsage', BOT_LIMITS, Date.now());
    if (decision !== 'ok') throw new HttpsError('resource-exhausted', 'The bot has talked enough for today.');

    let content: string;
    try {
      content = await callChatModel({
        fetchImpl: fetch,
        apiKey: OPENROUTER_API_KEY.value(),
        model: openRouterModel(CHESS_BOT_MODEL.value()),
        messages: buildBotMessages(req),
        timeoutMs: BOT_LIMITS.timeoutMs,
        maxTokens: BOT_LIMITS.maxOutputTokens,
        temperature: BOT_LIMITS.temperature,
      });
    } catch (err) {
      console.warn('chessBot upstream failed', err instanceof Error ? err.message : err);
      throw new HttpsError('unavailable', 'The bot is thinking about chess.');
    }

    const reply = parseBotReply(content);
    if (!reply.ok) {
      console.warn('chessBot rejected a reply', reply.reason);
      throw new HttpsError('unavailable', 'The bot lost its words.');
    }
    return { line: reply.value };
  },
);

export const turnCredentials = onCall(
  {
    region: 'europe-west2',
    secrets: [TURN_KEY_ID, TURN_KEY_API_TOKEN],
    timeoutSeconds: 10,
    memory: '256MiB',
    maxInstances: 3,
  },
  async (request) => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in to play with a friend.');
    try {
      const iceServers = await requestIceServers(TURN_KEY_ID.value().trim(), TURN_KEY_API_TOKEN.value().trim(), fetch);
      return { iceServers, ttlSeconds: TURN_TTL_SECONDS };
    } catch (error) {
      // The reason never contains the key; the browser falls back to a link without a relay.
      console.warn('turnCredentials failed:', error instanceof Error ? error.message : 'unknown');
      throw new HttpsError('unavailable', 'The relay is not available right now.');
    }
  },
);
