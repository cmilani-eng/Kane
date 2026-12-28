# Movie Animator: the "Others' movies" board

**Post it** in the Movie Animator saves the movie on the device (**Your movies**) and sends a copy to a board every visitor can open (**Others' movies**). The board is **off until the database rules are deployed** (below). Until then a posted movie is only saved on the device and the game says the board could not be reached.

Code: [`movieBoard.ts`](../src/games/movie-animator/movieBoard.ts) (send and read), the `movieBoard` block in [`database.rules.json`](../database.rules.json), [`rules-tests/movieBoard.rules.test.ts`](../rules-tests/movieBoard.rules.test.ts).

## What is stored

One record per post under `movieBoard/` in the Realtime Database: the packed movie (the same code a share link carries, at most 16,000 characters) the server's time and the id of the account that posted it (an opaque id, a guest's included, never a name). No device or page address. Recorded voices are never sent.

## Sign-in

Like everything on the database except the scoreboard, the board needs sign-in (`rulesGuard.test.ts` holds that line). A visitor with no account is signed in as a **guest** (Firebase Anonymous Auth) the first time they post or open Others' movies. Anonymous sign-in must be enabled in the Firebase console, as two-player KANE already needs.

## What keeps it safe

- Nothing read from the board is trusted. Every movie is unpacked and checked field by field, and typed lines and titles go through the word filter again in the reader's browser, so a record made by hand cannot show a line the game itself would refuse.
- The rules take only a new record of the right shape, from someone signed in. Nobody can change a post, choose its place on the board, or download more than the newest 24. Only the account that posted a movie can remove it.

## What it does not do

- **No limit on posting.** A guest account costs nothing, and a script can fill the board.
- **A report does not take a movie down.** It hides the movie on the reporter's device only. The owner acts on reports by hand (below).
- **A guest's posts belong to that browser.** Clearing site data makes a new guest, who can no longer delete the old posts.
- **The word filter is a word list.** It stops the words on it, phone numbers, email addresses and links. It cannot judge meaning.
- A script-driven browser (`navigator.webdriver`) never posts to or reads a live board. Preview and development builds that are given the live database address do.

## Report and delete

Tapping a movie on Others' movies offers **Watch**, and either **Delete** (your own post, after a confirmation) or **Report** (anyone else's).

- **Delete** removes the record for everyone. The copy in Your movies stays.
- **Report** writes `movieReports/<movie id>/<reporter's account id>: true` and hides the movie on that device from then on. Nobody can read reports from the site, and one account counts once per movie.

**Acting on reports** (owner, Firebase console, Realtime Database): open `movieReports`. Each key is a movie's id with the accounts that reported it underneath. To take the movie down, delete the record with the same id under `movieBoard`, then the report.

## Switching it on

1. Run `npm run test:rules`.
2. Publish with `npm run rules:deploy`. This leaves Firestore rules, Hosting and Functions alone.

To switch it off again, set `".read"` and the `$id` `".write"` in the `movieBoard` block to `false`, update the stamp that `npm test` prints, and run `npm run rules:deploy`.
