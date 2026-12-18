/**
 * Chess Masters — the talking bot's voice from the chessBot Cloud Function (OpenRouter behind
 * it). The persona is a sarcastic chess rival that stays kind to children; the rules for it live
 * server-side in functions/src/chessBot/chessBotCore.ts. The canned lines in chessChat.ts are
 * always the fallback: this module resolves null on any failure and the game carries on.
 *
 * Only the level, the language, an event name (and a piece for captures), a few facts about the
 * board (phase, material, the last move, odd things like a knight on the rim), the player's typed
 * line (chat only, 80 characters at most) and the bot's own last lines are sent — nothing about
 * the child. The API key never reaches the browser.
 *
 * Called by: ChessMastersScene.ts
 * Tested by: src/games/chess-masters/chessBotLlm.test.ts
 */
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from 'firebase/functions';
import { getFirebaseApp } from '../../firebase/app';
import { getCurrentAuthUser, isCloudAccount } from '../../firebase/auth';
import { EMULATOR_ENDPOINTS } from '../../firebase/emulatorConfig';
import { envWantsEmulators } from '../../firebase/publicConfig';
import type { KaneAuthUser } from '../../firebase/types';
import { getLocale } from '../../i18n';
import type { BanterEvent, BanterPiece } from './chessBanter';
import type { BoardFacts } from './chessInsight';
import type { Level } from './chessUpgrades';

/**
 * Off for everyone until the chessBot function is deployed with its OPENROUTER_API_KEY secret and the
 * privacy notice has been reviewed (see docs/chess-bot-llm.md). Testers can switch it on for one
 * browser with `?chessbot=on` (see testerSwitch).
 */
export const CHESS_LLM_BOT_ENABLED = false;

const TESTER_KEY = 'kane.chessBot.v1';

const REGION = 'europe-west2';
const FUNCTIONS_EMULATOR_PORT = 5001;
const CLIENT_TIMEOUT_MS = 7_000;
/** Same limit the server enforces. */
const MAX_LINE_CHARS = 90;
/** How many of the bot's own recent lines are sent, so it does not repeat itself. */
export const RECENT_LINES = 3;

/** What the bot is being asked to say something about. */
export type BotAsk =
  | { event: 'chat'; text: string; board?: BoardFacts }
  | { event: BanterEvent; piece?: BanterPiece; board?: BoardFacts };

export type BotAnswer =
  /** A line from the persona. */
  | { kind: 'line'; line: string }
  /** The player's message looked personal: it was not sent on, show the privacy reminder. */
  | { kind: 'privacy' };

/** The talking bot is for signed-in accounts (guests included), as with Ask Owl. */
export function botAvailable(enabled: boolean, user: KaneAuthUser | null): boolean {
  return enabled && isCloudAccount(user);
}

type TesterStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * A tester switch for trying the bot on the live site without turning it on for every player:
 * open the game with `?chessbot=on` (the choice is remembered in this browser) and `?chessbot=off`
 * to switch it off again. The server still needs a signed-in player and applies the same
 * privacy checks, caps and reply checks.
 */
export function testerSwitch(search: string, storage: TesterStorage | null): boolean {
  if (!storage) return false;
  try {
    const asked = new URLSearchParams(search).get('chessbot');
    if (asked === 'on') storage.setItem(TESTER_KEY, '1');
    else if (asked === 'off') storage.removeItem(TESTER_KEY);
    return storage.getItem(TESTER_KEY) === '1';
  } catch {
    return false;
  }
}

const browserStorage = (): TesterStorage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

const testerOn = (): boolean => testerSwitch(typeof location === 'undefined' ? '' : location.search, browserStorage());

export const llmBotAvailable = (): boolean => botAvailable(CHESS_LLM_BOT_ENABLED || testerOn(), getCurrentAuthUser());

/** Why the last request to the bot got no line, for the tester note (null once one has worked). */
let lastFailure: string | null = null;

/**
 * For testers only (the `?chessbot=on` switch, not the public flag): a few words on why a canned
 * line was shown instead of the persona, so a tester need not read logs or a console. Null when
 * the bot is off for this player, so nobody else ever sees it.
 */
export function testerNote(tester: boolean, signedIn: boolean, failure: string | null): string | null {
  if (!tester) return null;
  if (!signedIn) return 'signed out';
  return failure ?? 'no answer';
}

export const currentTesterNote = (): string | null =>
  testerNote(!CHESS_LLM_BOT_ENABLED && testerOn(), isCloudAccount(getCurrentAuthUser()), lastFailure);

/** `functions/unavailable` becomes `unavailable`; anything without a code becomes `error`. */
export function failureWord(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' && code ? code.replace(/^functions\//, '') : 'error';
}

let functions: Functions | null = null;

function botFunctions(): Functions | null {
  if (functions) return functions;
  const app = getFirebaseApp();
  if (!app) return null;
  functions = getFunctions(app, REGION);
  if (envWantsEmulators()) connectFunctionsEmulator(functions, EMULATOR_ENDPOINTS.firestoreHost, FUNCTIONS_EMULATOR_PORT);
  return functions;
}

/** Defence in depth: the server already validated the reply, but check its shape again here. */
export function readBotAnswer(data: unknown): BotAnswer | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as { line?: unknown; privacy?: unknown };
  if (d.privacy === true) return { kind: 'privacy' };
  if (typeof d.line !== 'string') return null;
  const line = d.line.replace(/\s+/g, ' ').trim();
  if (!line || line.length > MAX_LINE_CHARS || /[<>]/.test(line)) return null;
  return { kind: 'line', line };
}

/** Resolves null on any failure, so the caller just uses a canned line (or stays quiet). */
export async function askChessBot(level: Level, ask: BotAsk, recent: readonly string[]): Promise<BotAnswer | null> {
  const fns = botFunctions();
  if (!fns) {
    lastFailure = 'no connection';
    return null;
  }
  const call = httpsCallable(fns, 'chessBot', { timeout: CLIENT_TIMEOUT_MS });
  try {
    const result = await call({
      level,
      locale: getLocale(),
      event: ask.event,
      ...('piece' in ask && ask.piece ? { piece: ask.piece } : {}),
      ...(ask.event === 'chat' ? { text: ask.text } : {}),
      ...(ask.board ? { board: ask.board } : {}),
      recent: recent.slice(-RECENT_LINES),
    });
    const answer = readBotAnswer(result.data);
    lastFailure = answer ? null : 'bad answer';
    return answer;
  } catch (err) {
    console.info('[Chess Masters] The talking bot is unavailable', err);
    lastFailure = failureWord(err);
    return null;
  }
}
