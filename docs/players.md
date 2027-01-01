# Profiles, friends, bans and suggestions

The picker's header has **Profile** and **Suggestions** for everybody, and **Admin** for the site's owner. All of it lives in the Realtime Database; [`database.rules.json`](../database.rules.json) is what enforces it, and the screens only follow. The code is `src/social/` plus the sheets in `src/presentation/ui/` (`profilePanel`, `invitePanel`, `inviteKey`, `inviteNotice`, `ideasPanel`, `adminPanel`, `lobbyRoom`, `banNotice`).

| Path | Holds | Who |
|------|-------|-----|
| `players/<uid>` | name, avatar, friend code, last saved | anyone signed in reads one; the owner reads all; you write your own |
| `friendCodes/<code>` | whose code it is | claimed once per player, never changed |
| `friends/<me>/<them>` | `asked`, `yes` or `no` | only `<me>` reads; a `no` stops them asking again |
| `online/<uid>/<page>` | `true` while that player has a page of the site open | the player and the friends they accepted read; you write your own; anybody may clear an entry |
| `invites/<to>/<from>` | a game's id, and the code of the lobby to meet in when it has one | only `<to>` reads; a friend `<to>` accepted writes their own; either clears it |
| `bans/<uid>` | `on`, and when | only the owner writes; the player reads their own |
| `freeFighters/<uid>` | `true` for a player who has every Fighter Heroes fighter free; switched in **Admin**, and gone when it is taken back | only the owner writes; the player reads their own |
| `ideas/<id>` | a suggestion and its sender | anyone signed in and not banned sends; only the owner reads and deletes |
| `movieOwners/<uid>` | `true` for the site's owner; the [movie board](movie-board.md) uses the same list | nobody, from the site: set it by hand, as below |
| `matches/<code>/walk/<uid>` | where a character is heading in the lobby | the lobby's two players, each their own |

An avatar is one of the Movie Animator's cartoon people, stored as `<hair>-<colour>`. Nothing is uploaded, so there is no picture to moderate. `owner` is the crowned one, which the rules refuse to everybody else.

## Who is online

The top of the picker shows the player's own picture and their friends', with **Online** in green under whoever has the site open. Friends who are online come first. The last place is the **Invite** key; when the pictures do not all fit, it says how many more there are.

Each open page writes one entry under `online/<uid>`, and the database removes it when that page's connection ends. A connection that drops without a goodbye, such as a phone losing signal, is noticed after about a minute. Clearing an entry needs no sign-in because the database checks the rules again when it does that, and by then the player may have logged out: refused, it would show them online for good. The entry's name is random, and only the player and their friends can read it.

## Inviting a friend

**Invite**, or a friend's picture, opens a sheet to pick a friend who is online and a game. Only games friends play together are offered: those marked `friendLobby` in `src/games/registry.ts` (Kane, Chess Masters, Fighter Heroes and Squad Showdown). The sheet opens a lobby and takes the player there, and the invite carries its code.

The friend gets a bar with **Join** and **Not now** wherever they are on the site. **Join** loads `/?game=<id>&join=<code>`, which ends the game they were in; the game's first scene reads the code. Kane's lobby has the same invite buttons. A game with its own kind of room gives the sheet a `hostRoom` function, which opens that room and returns its code. See [multiplayer.md](multiplayer.md).

While a friend is online, those games have a small invite key beside "← Games" (`src/presentation/ui/inviteKey.ts`). It opens the same sheet for that game only, and the game stands still meanwhile. The invite leads both to the lobby and ends the game being played; in a game against a friend there is no key. A game with something else in that corner calls `placeInviteKey`.

There is one invite at a time from each friend. The database removes it when it is answered or when the sender's page closes, and it is not shown while the sender is offline.

## Making an account the owner

1. On the site, open **Profile**, log in with an email or Google account and copy the **Player ID** at the bottom.
2. Run `npm run owner:add -- <that ID>`, with the same Firebase login as `npm run rules:deploy`. Or, in the Firebase console, under **Realtime Database → Data**, add `movieOwners/<that ID>` with the value `true`.

An account already listed there for the movie board needs nothing more. The Admin button appears within a second or so. None of this works until the live rules are the ones in git: see [scoreboard.md](scoreboard.md#when-the-live-rules-are-out-of-date). Use one of those: a guest account is lost with the browser's data.

## What a ban does

- A banned player sees a notice instead of the site, at once if they are on it, and it stays until the owner presses **Let back in**. Then they are told once that they are back.
- The rules refuse a banned account anything others would see: hosting or joining a lobby, walking in one, posting a movie, a profile, a friend request, a suggestion.
- The movie board's own **Ban** key is a smaller thing: it removes that post and stops the account posting movies, with no notice, and is lifted in the console.
- A ban is on the **account**. Somebody who clears their browser's data, or opens another browser, is a new guest and has to be banned again. Stopping that needs sign-up with an email for everybody, which the games do not ask for.
- The check is not on the match record as a whole, because the database runs it again when anything inside changes: it would refuse the clean-up that tells a friend the banned player has left.
