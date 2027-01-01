# Movie Animator: the "Others' movies" board

**Post it** in the Movie Animator saves the movie on the device (**Your movies**) and sends a copy to a board every visitor can open (**Others' movies**). The board is **off until the database rules are deployed** (below). Until then a posted movie is only saved on the device and the game says the board could not be reached.

Code: [`movieBoard.ts`](../src/games/movie-animator/movieBoard.ts) (send and read), the `movieBoard` block in [`database.rules.json`](../database.rules.json), [`rules-tests/movieBoard.rules.test.ts`](../rules-tests/movieBoard.rules.test.ts).

## What is stored

One record per post under `movieBoard/` in the Realtime Database: the packed movie (the same code a share link carries, at most 16,000 characters) the server's time and the id of the account that posted it (an opaque id, a guest's included, never a name). No device or page address. Recorded voices are never sent.

## Sign-in

Like everything on the database except the scoreboard, the board needs sign-in (`rulesGuard.test.ts` holds that line). A visitor with no account is signed in as a **guest** (Firebase Anonymous Auth) the first time they post or open Others' movies. Anonymous sign-in must be enabled in the Firebase console, as two-player KANE already needs.

## What keeps it safe

- Nothing read from the board is trusted. Every movie is unpacked and checked field by field, and typed lines and titles go through the word filter again in the reader's browser, so a record made by hand cannot show a line the game itself would refuse.
- The rules take only a new record of the right shape, from someone signed in. Nobody can change a post (its maker and the owner included), choose its place on the board, or list more than 24 at a time (a single post can be read by its id, which is how the shelves below are shown). Only the account that posted a movie, or the owner, can remove it.
- In the game, a movie that came from someone else (the board or a share link), and your own once it is posted, opens to **watch only**: Play, Start, the timeline and Back, with nothing to edit. Your own can still be renamed and posted again from Your movies. Renaming changes the name on your device only. Posting again puts up a new post and then removes your earlier one (if it is among the newest 24), so the new one is no longer on **For you** until the owner adds it again. **Post it** asks for a name first when the movie has none. A movie you deleted from the board stays watch only in Your movies, and can be posted again.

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

## The owner: For you, Owner's videos and Ban

Others' movies has three tabs: **All movies** (every post), **For you** (posts the owner picked) and **Owner's videos** (the owner's own posts). Each is one list, newest first, that loads 24 more as it is scrolled.

**Becoming the owner.** The owner is any account listed under `movieOwners/` in the Realtime Database. Nothing on the site can write there; it is set once by hand:

1. In the game, open **Others' movies → Account**. It shows this device's account ID, with **Copy ID**, and **Sign in** to use an email account instead (a guest works too, but only in that one browser).
2. Copy that ID (it is the account's **User UID**, also listed under **Authentication → Users** in the Firebase console).
3. In **Realtime Database → Data**, add `movieOwners/<that UID>` with the value `true`.

From then on that account sees extra keys when it taps a movie on any tab:

- **Add to For you** / **Remove from For you** writes or clears `movieShelf/forYou/<movie id>`.
- **Ban** (on someone else's post, after a confirmation) removes the post for everyone and writes `movieBanned/<poster's account id>: true`, after which the rules refuse new posts from that account. To lift a ban, delete that entry in the console.
- The owner's own posts are added to `movieShelf/owner/` as they are posted. Opening **Owner's videos** as the owner adds the ones it lacks: posts from this account, and posts identical to the ones saved as posted on this device (made as a guest before logging in). It looks at the newest 24 posts.

The rules enforce every part of this: only an account under `movieOwners` can write a shelf or a ban or remove another account's post. An account can read only its own `movieOwners` entry, and nobody can read `movieBanned` from the site.

Limits: a ban stops one account. A banned guest who clears their site data becomes a new guest and can post again. A ban removes the one post; the maker's other posts stay until each is banned or deleted.

## Switching it on

1. Run `npm run test:rules`.
2. Publish with `npm run rules:deploy`. This leaves Firestore rules, Hosting and Functions alone.

To switch it off again, set `".read"` and the `$id` `".write"` in the `movieBoard` block to `false`, update the stamp that `npm test` prints, and run `npm run rules:deploy`.
