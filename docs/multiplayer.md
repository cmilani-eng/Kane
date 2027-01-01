# Kane multiplayer (friend lobby, two players)

## How a match is connected

1. **Lobby** — host and guest meet on a code in the Realtime Database (`lobbies/$code`).
   The guest types the code, or answers an invite that carries it ([players.md](players.md#inviting-a-friend)).
2. **Direct link** — each browser opens a WebRTC data channel to the other. The offer,
   answer and ICE candidates travel through the database (`matches/$code/signal`); the
   orders themselves then go browser to browser.
3. **Lockstep** — both browsers run the same simulation at 20 ticks a second. An order
   takes effect a few ticks after it is given (the *delay*), so both apply it on the same
   tick. Only orders, a "ready up to tick N" frontier and a state hash every 30 ticks are
   sent; the world is never sent.
4. **Fallback** — if the direct link cannot open in 6 seconds (no WebRTC in the browser,
   or a network that blocks it), the same messages go through the database instead. If the
   direct link is lost during a match, both sides move to the database and carry on
   (`failoverTransport.ts`); the orders the friend may have missed are sent again, and
   each side raises its own order delay to the database path's 8 ticks.

The label under the match clock says which path is in use: `Direct link · 42 ms`
(browser to browser), `Relay server · 60 ms` (the data channel through TURN), or
`Slow link (database)`.

## What sets how responsive it feels

- **Delay** is `ceil((round-trip / 2 + 60 ms) / 50 ms) + 1` ticks, between 4 and 12
  (200 ms to 600 ms). The round-trip is the fastest of five pings on the data channel,
  taken by the host after the channel opens. The database fallback uses 8 ticks.
- A click is answered at once with a ring on the ground and a sound; the units start
  moving when the order's tick comes.
- If a browser's orders arrive late the other waits ("Waiting for your friend…").
  Three waits within ten seconds raise that side's delay by a tick (up to 12), so a
  link that is slower or less steady than first measured stops stuttering.
- A hidden tab keeps its battle stepping from a worker timer
  (`presentation/backgroundTicker.ts`), so switching tabs does not freeze the friend. A
  phone that suspends a background tab entirely still does. The pause menu pauses both.
- A player who is gone from the match (presence removed) and silent for 20 seconds
  forfeits: the other is given the win. Presence alone is not enough, so a database
  blip while orders still arrive does not end the match. Presence is written again on
  every reconnection.

## Rejoining after a page reload

A player who reloads the page mid-match goes back into it (`networking/rejoinStore.ts`).
The battle is deterministic, so each browser keeps, in the tab's session storage, how
the match was started and the orders applied on every tick. After a reload the picker
opens Kane again, the menu starts the battle with that log, and the battle is replayed
up to the tick it had reached (a few seconds of "Rejoining the match…"), then lockstep
carries on from its saved position.

- The friend sees the forfeit countdown meanwhile. The reload has to finish within the
  20 seconds before the forfeit; the log is ignored once it is 25 seconds old.
- A rejoined match continues on the database path for both players. The direct link is
  not opened again.
- The log lives in the tab: closing the tab, or opening the game in another one, does
  not rejoin. Ending the match or leaving it clears the log.
- A side that fell behind (the replay, a long freeze) runs faster than real time until
  it is back within its own delay of the friend (`lockstep.behind`).

## TURN relay

Public STUN is enough for most home networks. Some mobile and office networks will not
let two browsers reach each other; a TURN relay passes the data channel through a server
so those matches still get a fast link instead of the database path.

The relay is Cloudflare Realtime TURN. Its key stays in Secret Manager. The
`turnCredentials` Cloud Function (`functions/src/turn/turnCore.ts`) trades it for
credentials that last three hours and hands them to a signed-in browser
(`src/networking/turnCredentials.ts`). The browser asks when a friend is seated in the
lobby, re-uses the answer for 30 minutes, and waits at most 2.5 seconds for it at match
start. If the function fails, the match starts with STUN only, as before.

The lookup is off by default: the browser asks only in a build made with
`VITE_TURN_FUNCTION=true`.

One-time setup:

1. In the Cloudflare dashboard open **Realtime → TURN Server** and create a TURN key.
   Copy the key ID and the secret (the secret is shown once).
2. Store both and deploy the function:
   ```bash
   firebase functions:secrets:set TURN_KEY_ID
   firebase functions:secrets:set TURN_KEY_API_TOKEN
   firebase deploy --only functions:turnCredentials
   ```
3. Add a repository secret `VITE_TURN_FUNCTION` with the value `true` (the dev hosting
   workflow passes it to the build) and redeploy hosting.

Relayed traffic is billed by Cloudflare per GB past
its free allowance; lockstep sends a few kilobytes a minute. Anyone who can sign in
(guest sign-in included) can ask for credentials, so watch the TURN usage graph and
replace the key if it is misused.

`VITE_TURN_URLS`, `VITE_TURN_USERNAME` and `VITE_TURN_CREDENTIAL` remain for a relay of
your own (and for local testing). Those values are visible in the bundle.

## Squad Showdown's rooms

Squad Showdown (`src/games/squad-showdown/`) is not played over the connection above. Up to ten friends share a room at `showdown/<code>` in the Realtime Database (`showdownNet.ts`), and everything goes through the database:

- `meta` is the host's: team sizes (`1v1` to `5v5`, and the uneven ones), the map (`arena`, `backrooms`, `ship`, `skyscraper` or `castle`; a room without one is on the arena), `lobby` or `play`, and the match count. The host starts a match only when both teams hold exactly the players the mode names; there are no bots outside practice.
- `p/<uid>` is each player's seat: name, team, weapon, and the side weapon to throw (a grenade when there is none).
- `s/<uid>` is each player's own fighter, written ten times a second: place, facing, health, times knocked out, and how high it has jumped.
- `shots/<id>` is one pull of a trigger or one throw of a side weapon, written once. Every browser flies the shot itself.

No browser is in charge. Each one moves and hurts only its own fighter, so a hit is decided by the player who was hit, and a team's score is the other team's knock-outs added up. A player who leaves is taken out of the match, and a team with nobody left loses.

The rules for these paths are in `database.rules.json` and tested by `rules-tests/showdown.rules.test.ts`.

## Chess Masters against a friend

The invited friend and the host meet in the same lobby as Kane's players. After that nothing is peer to peer: each player writes numbered messages at `matches/$code/cmd/$uid/<n>`, under the same rules as Kane's fallback commands, and marks their presence as in Kane.

- Both browsers start the same game from the same seed, so only what a player does is sent: the host's mode, each side's upgrades, every action, and resigning, running out of time or leaving. `chessFriend.ts` holds the messages and the flow, `networking/friendTable.ts` the connection.
- Each browser checks the friend's actions against the rules of chess and the upgrade budget. The Blitz clock is not checked: each player's own clock counts.
- The host picks the mode of every game, and the colours change over each time. A connection lost for 20 seconds, or leaving, loses the game. Games against friends earn no points.

## Fighter Heroes against a friend

The same lobby and messages as Chess Masters (`networking/friendTable.ts`), and a direct link besides, as in Kane. Until the link opens, and if it is lost, the same messages go through the database, where the newest sixteen take the place of older ones.

- The player who made the room is the host. Their browser runs the rules and sends the fight as it stands, 30 times a second by the direct link and 10 through the database; the guest's sends which way they walk and what they press. So the two never disagree, but the guest's moves start one round trip later than the host's.
- Every message says everything its sender has to say (`fightFriend.ts`), so a lost one is made good by the next. What arrives is checked before it is used.
- The fight waits when nothing has come from the friend for two seconds: a hidden tab, or a lost connection. A connection lost for 20 seconds ends it.
- Each player chooses from the fighters they have bought, and the host chooses the map. Like games of chess against friends, these fights earn no points.

## Testing with two browsers

`scripts/mpMatch.mjs` (`npm run test:mp`) opens two Chrome windows, hosts and joins a
lobby, plays a match and reports the tick rate, the stalls, the delay and whether the two
sides stayed in sync. It needs the Auth and Database emulators and a dev server; the
header of the script lists the commands and the options for added lag, no WebRTC, a
direct link that drops mid-match, a hidden tab, a player who leaves, a page reload (`MP_RELOAD_AT`), and a rematch. With `VITE_TURN_*` pointing at a local
TURN server, `MP_NO_WEBRTC=relay` allows only relayed candidates, which checks the relay
path.

Playtest lines in the console start with `[KANE] mp` (`transport`, `rtt`, `delay`,
`stall`, `failover`, `desync`).
