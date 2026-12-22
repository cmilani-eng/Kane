# Movie Animator: the "Others' movies" board

**Post it** in the Movie Animator saves the movie on the device (**Your movies**) and sends a copy to a board every visitor can open (**Others' movies**). The board is **off until the database rules are deployed** (below). Until then a posted movie is only saved on the device and the game says the board could not be reached.

Code: [`movieBoard.ts`](../src/games/movie-animator/movieBoard.ts) (send and read), the `movieBoard` block in [`database.rules.json`](../database.rules.json), [`rules-tests/movieBoard.rules.test.ts`](../rules-tests/movieBoard.rules.test.ts).

## What is stored

One record per post under `movieBoard/` in the Realtime Database: the packed movie (the same code a share link carries, at most 16,000 characters) and the server's time. No name, account, device or page address. Recorded voices are never sent.

## Sign-in

Like everything on the database except the scoreboard, the board needs sign-in (`rulesGuard.test.ts` holds that line). A visitor with no account is signed in as a **guest** (Firebase Anonymous Auth) the first time they post or open Others' movies. Anonymous sign-in must be enabled in the Firebase console, as two-player KANE already needs.

## What keeps it safe

- Nothing read from the board is trusted. Every movie is unpacked and checked field by field, and typed lines and titles go through the word filter again in the reader's browser, so a record made by hand cannot show a line the game itself would refuse.
- The rules take only a new record of the right shape, from someone signed in. Nobody can change or remove a post, choose its place on the board, or download more than the newest 24.

## What it does not do

- **No limit on posting.** A guest account costs nothing, a record does not say who posted it, and a script can fill the board.
- **No report or delete button.** The owner removes a movie in the Firebase console: Realtime Database, `movieBoard`, delete the record.
- **The word filter is a word list.** It stops the words on it, phone numbers, email addresses and links. It cannot judge meaning.
- A script-driven browser (`navigator.webdriver`) never posts to or reads a live board. Preview and development builds that are given the live database address do.

## Switching it on

1. Run `npm run test:rules`.
2. Publish with `npx firebase deploy --only database --project kane-rts-game`. This leaves Firestore rules, Hosting and Functions alone.

To switch it off again, set `".read"` and the `$id` `".write"` in the `movieBoard` block to `false` and deploy.
