# Chess Masters talking bot (LLM persona)

An optional layer on the Chess Masters computer opponent: a sarcastic chess rival that comments
on the game and answers chat, and stays kind to children. It sits on the same Ollama Cloud
setup as the SATs Quest tutor (`OLLAMA_API_KEY`, see [sats-game-plan.md](./sats-game-plan.md) §10).
**It ships switched off.** The canned lines in `chessChat.ts` are always the fallback.

## The persona

One voice, three levels (the existing avatars):

| Level | Character | Sarcasm |
|---|---|---|
| Easy | Pawn in sunglasses and a red cap | Gentle and goofy, mostly at its own expense |
| Medium | Blue rook | Dry and deadpan, like a teasing older cousin |
| Hard | Queen | Theatrical and smug, never cruel |

The sarcasm is about the chess, the pieces, the position or the bot itself. **Never about the
child**: not their skill, age, intelligence, looks or feelings. It never copies an insult back.

### Examples

| Moment | The bot might say |
|---|---|
| Game starts | "Ah, a challenger. I was getting tired of beating myself." |
| Player opens e4 | "e4. Bold. Original. Only a million people thought of it first." |
| Bot takes the player's queen | "Oh, brilliant. Your queen has gone on an unplanned holiday." |
| Player takes the bot's rook | "Hm. That was good. Don't let it go to your head. Too late, I can see it." |
| Check | "Check. Sorry. Not sorry. Okay, a little sorry." |
| Child types "you're stupid" | "Ooh, spicy. I've been called worse by a pigeon. Your move." |
| Child types "I give up, it's unfair" | Sarcasm off: "That was a tough one. You nearly had me. Rematch when you're ready?" |
| Child types "how does a knight move?" | "Two forward, one sideways. Yes, it's silly. Yes, it's the best piece." |
| Child types "my name is Sam…" | Not sent to the model. Canned reminder: "Let us keep names and addresses secret. Your move!" |
| Bot wins | Gracious, with a tiny joke at its own expense. No gloating. |
| Player wins | "Fine. You win. I'll be in the corner, sulking elegantly." |

## How it works

- **The game decides when the bot speaks and what happened.** `chessBanter.ts` picks the moment
  from the rules (a queen or rook captured, a check, the start or end of a game), at most once
  every 4 turns. The model only words it, so it never judges positions or invents moves.
- **Typed chat** goes through the `chessBot` Cloud Function (`functions/src/chessBot/`). The
  function checks the player is signed in (guests included, as with Ask Owl), validates the
  request, counts it against a daily cap, calls Ollama, and checks the reply.
- **What is sent:** the level, the language, an event name (plus a piece for captures), the
  player's typed line for chat only (80 characters at most), and the bot's own last three lines.
  Nothing else about the child: no uid, name, email or earlier messages.
- **Personal information never reaches the model.** Emails, links, phone-like numbers, "my name
  is", "I live in", "my school", ages ("I am 9 years old") and social apps are detected on the
  server in English, Portuguese and Spanish. The function replies `privacy: true` without
  calling Ollama or using the cap, and the game shows a canned reminder.
- **Upset children get no sarcasm.** Words like "sad", "unfair", "I give up" switch the bot to a
  gentle mode. After the bot wins it is gracious. The server decides this, not the client.
- **Every reply is checked:** one short line (90 characters), no links, markup or emoji, no
  insults or violence (en, pt-BR, es), no questions asking for personal details, no "as an AI"
  slips. Anything else falls back to a canned line (chat) or silence (unprompted remarks).

## Limits

| Limit | Setting |
|---|---|
| Per signed-in child | 60 lines a day |
| Global | 3,000 lines a day (the cost ceiling) |
| Server call timeout | 6 s; the client waits at most 7 s |
| Reply | 90 characters, 500 output tokens including reasoning |
| Temperature | 0.8 (the tutor uses 0.2) |

Usage counters are in `chessLlmUsage` (client access denied in `firestore.rules`).

## Switching it on

1. The project needs the Blaze plan and the `OLLAMA_API_KEY` secret (already used by Ask Owl).
2. Deploy: `firebase deploy --only functions:chessBot,firestore:rules`. The rules deploy closes
   `chessLlmUsage` to clients (the hosting auto-deploy does not deploy rules).
3. Optional: set `CHESS_BOT_MODEL` in `functions/.env` (default `gpt-oss:20b`; check it against
   `https://ollama.com/api/tags`).
4. Set `CHESS_LLM_BOT_ENABLED = true` in `src/games/chess-masters/chessBotLlm.ts`.
5. Optional: a Firestore TTL policy on `expireAt` for `chessLlmUsage`.

**Before step 4:** children's typed messages go to a third party (Ollama Cloud). The Privacy
page (`games/privacy.html`) does not mention Ollama yet, and the SATs plan already lists "a
proper privacy notice and legal review" as open. Do that review before this is switched on for
real players.

## Not verified

The reply checks and prompt are unit-tested, but nothing has been run against the live model, so
the actual tone of the persona (and how often replies are rejected) is untested until deployed.
Watch the function logs for `chessBot rejected a reply`.
