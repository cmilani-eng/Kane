# Chess Masters talking bot (LLM persona)

An optional layer on the Chess Masters computer opponent: a sarcastic chess rival that comments
on the game (the pieces, the material, the last move) and answers chat, and stays kind to children. It sits on the same OpenRouter
setup as the SATs Quest tutor (`OPENROUTER_API_KEY`, see [sats-game-plan.md](./sats-game-plan.md) §10).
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

Jokes are about the board in front of it: the pieces, the squares and the material.

| Moment | The bot might say |
|---|---|
| A knight on the edge of the board | "Your knight on a3 is enjoying the view. Shame about the chess." |
| Player's queen out on move 3 | "That queen left home awfully early. Bring a coat." |
| One of the player's pieces is left unprotected | "Your bishop looks lonely out there. And tasty." |
| One of the bot's own pieces is left unprotected | "Okay, I left my rook hanging. A bold strategy. Don't look." |
| Pieces are traded one for one | "A fair swap. I'll pretend I planned that." |
| The player is a few pawns up | "You're ahead by three pawns. Enjoy it. I'm sulking quietly." |
| The player's knights and bishops are all still at home | "Your bishops are still asleep. Should I whisper?" |
| A pawn nears the far end | "That pawn is dreaming of becoming a queen. Adorable." |
| Child asks "how am I doing?" | A joke about the real material count and the last move, not a vague one. |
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

- **The game decides when the bot speaks and what is on the board.** `chessBanter.ts` picks the
  moment from the rules: a queen or rook captured, a check, the start or end of a game, or a
  quiet move by the player when something odd is on the board (or after six quiet turns). At
  most one unprompted remark every 3 turns, and a funny fact about the board is only used once
  per game.
- **The facts come from the real position.** `chessInsight.ts` works out the phase, the material
  in pawns, the last move (piece, square, capture, check, castling, promotion) and up to three
  notes: a piece left loose, a trade, a pawn racing for the far end, an early queen, a king that
  has not moved, knights and bishops still asleep, a knight on the rim. The model only jokes
  about those facts, so it cannot invent a move.
- **Typed chat** goes through the `chessBot` Cloud Function (`functions/src/chessBot/`). The
  function checks the player is signed in (guests included, as with Ask Owl), validates the
  request, counts it against a daily cap, calls OpenRouter, and checks the reply.
- **What is sent:** the level, the language, an event name (plus a piece for captures), the board
  facts above (fixed values only: phase, a number for material, a square name and a few flags,
  validated strictly on the server), the player's typed line for chat only (80 characters at
  most), and the bot's own last three lines. Nothing else about the child: no uid, name, email
  or earlier messages.
- **Chat history:** the CHAT button next to Help/Flip/Menu opens the last five interactions (what
  the player said with the bot's reply, or a remark the bot made on its own). It pauses the game
  while it is open.
- **Personal information never reaches the model.** Emails, links, phone-like numbers, "my name
  is", "I live in", "my school", ages ("I am 9 years old") and social apps are detected on the
  server in English, Portuguese and Spanish. The function replies `privacy: true` without
  calling OpenRouter or using the cap, and the game shows a canned reminder.
- **Upset children get no sarcasm.** Words like "sad", "unfair", "I give up" switch the bot to a
  gentle mode. After the bot wins it is gracious. The server decides this, not the client.
- **Chat answers the child first.** For typed chat the prompt tells the persona to answer what
  was actually said (a rules question such as "the horsey goes diagonally, right?" gets the correct
  one-line answer with a joke; chit-chat such as "say cheese" is played along with) and to bring in
  the board only if it fits. For the game's own moments it jokes about one concrete board fact. In
  both cases it is told never to reuse the wording of its last three lines.
- **Every reply is checked:** one short line (90 characters; a reply a little over is cut back to
  its last whole sentence rather than thrown away), no links, markup or emoji, no insults or
  violence (en, pt-BR, es), no questions asking for personal details, no "as an AI" slips.
  Anything else falls back to a canned line (chat) or silence (unprompted remarks).
- **Why a canned line was used (testers only):** with `?chessbot=on`, a canned chat reply carries
  a short tag such as `[canned: signed out]`, `[canned: unavailable]` or `[canned: no answer]`.
  No tag on a canned line means the switch is not on in that browser. Players who are not testers
  never see the tag.

## Limits

| Limit | Setting |
|---|---|
| Account | `LLM_CALLS_PER_DAY` in `functions/.env`, shared with Ask Owl: 50 by default (a free OpenRouter account); set it to 1000 once $10 of credit has been bought |
| All children | Half of the account's calls (25, or 500), so Ask Owl always has the rest |
| Per signed-in child | A twentieth of the account's calls (3, or 50), never more than 100 lines a day |
| Server call timeout | 6 s; the client waits at most 7 s |
| Reply | 90 characters, 500 output tokens including reasoning |
| Temperature | 0.8 (the tutor uses 0.2) |

Usage counters are in `chessLlmUsage` (client access denied in `firestore.rules`).

## Switching it on

1. The project needs the Blaze plan and the `OPENROUTER_API_KEY` secret (already used by Ask Owl).
2. Deploy: `firebase deploy --only functions:chessBot,firestore:rules`. The rules deploy closes
   `chessLlmUsage` to clients (the hosting auto-deploy does not deploy rules).
3. Optional: set `CHESS_BOT_MODEL` in `functions/.env` (default `google/gemma-4-26b-a4b-it:free`; check it at
   `https://openrouter.ai/models?max_price=0`).
4. Set `CHESS_LLM_BOT_ENABLED = true` in `src/games/chess-masters/chessBotLlm.ts`.

**Trying it first, without turning it on for everyone:** open the game once with
`/?game=chess-masters&chessbot=on` while signed in. That switches the bot on for that browser
only (it is remembered); `?chessbot=off` switches it off again. The server still applies the
same sign-in, privacy checks, caps and reply checks. After a change to the `chessBot` function,
redeploy it (step 2) before testing: an older deployment rejects the newer board facts and the
bot falls back to its canned lines.
5. Optional: a Firestore TTL policy on `expireAt` for `chessLlmUsage`.

**Before step 4:** children's typed messages go to a third party (OpenRouter, and the model provider it routes to). Turn off "allow providers that may train on your data" for free models in the OpenRouter account's privacy settings. The Privacy
page (`games/privacy.html`) does not mention OpenRouter yet, and the SATs plan already lists "a
proper privacy notice and legal review" as open. Do that review before this is switched on for
real players.

## Not verified

The reply checks and prompt are unit-tested, but nothing has been run against the live model, so
the actual tone of the persona (and how often replies are rejected) is untested until deployed.
Watch the function logs for `chessBot rejected a reply`.
