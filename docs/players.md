# Profiles, friends, bans and suggestions

The picker's header has **Profile** and **Suggestions** for everybody, and **Admin** for the site's owner. All of it lives in the Realtime Database; [`database.rules.json`](../database.rules.json) is what enforces it, and the screens only follow. The code is `src/social/` plus the sheets in `src/presentation/ui/` (`profilePanel`, `ideasPanel`, `adminPanel`, `lobbyRoom`, `banNotice`).

| Path | Holds | Who |
|------|-------|-----|
| `players/<uid>` | name, avatar, friend code, last saved | anyone signed in reads one; the owner reads all; you write your own |
| `friendCodes/<code>` | whose code it is | claimed once per player, never changed |
| `friends/<me>/<them>` | `asked`, `yes` or `no` | only `<me>` reads; a `no` stops them asking again |
| `bans/<uid>` | `on`, and when | only the owner writes; the player reads their own |
| `ideas/<id>` | a suggestion and its sender | anyone signed in and not banned sends; only the owner reads and deletes |
| `movieOwners/<uid>` | `true` for the site's owner; the [movie board](movie-board.md) uses the same list | nobody, from the site: set it by hand, as below |
| `matches/<code>/walk/<uid>` | where a character is heading in the lobby | the lobby's two players, each their own |

An avatar is one of eight people and a shirt colour, stored as `<person>-<colour>`; both parts are colour names, which is what the rules check. Nothing is uploaded, so there is no picture to moderate. `owner` is the crowned one, which the rules refuse to everybody else.

The pictures are in `src/social/people/`, drawn by `src/social/avatar.ts`:

- `<person>-face.webp`: the portrait, 320 × 320, and to its right the same shirt alone, in white. The site dyes that shirt and lays it on top.
- `<person>-walk.webp`: nine frames of 176 × 256, facing right (standing, then eight of a stride), and under them the shirts alone.
- `owner-*.webp` have no separate shirt.

They are invented people, made in Blender from [MakeHuman](http://www.makehumancommunity.org/) bodies, hair and clothes that are all CC0 (public domain), so they need no credit.

## Making an account the owner

1. On the site, open **Profile**, log in with an email or Google account and copy the **Player ID** at the bottom.
2. In the Firebase console, under **Realtime Database → Data**, add `movieOwners/<that ID>` with the value `true`.

An account already listed there for the movie board needs nothing more. The Admin button appears within a second or so. None of this works until the live rules are the ones in git: see [scoreboard.md](scoreboard.md#when-the-live-rules-are-out-of-date). Use one of those: a guest account is lost with the browser's data.

## What a ban does

- A banned player sees a notice instead of the site, at once if they are on it, and it stays until the owner presses **Let back in**. Then they are told once that they are back.
- The rules refuse a banned account anything others would see: hosting or joining a lobby, walking in one, posting a movie, a profile, a friend request, a suggestion.
- The movie board's own **Ban** key is a smaller thing: it removes that post and stops the account posting movies, with no notice, and is lifted in the console.
- A ban is on the **account**. Somebody who clears their browser's data, or opens another browser, is a new guest and has to be banned again. Stopping that needs sign-up with an email for everybody, which the games do not ask for.
- The check is not on the match record as a whole, because the database runs it again when anything inside changes: it would refuse the clean-up that tells a friend the banned player has left.
