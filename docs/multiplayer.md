# Kane multiplayer (friend lobby, two players)

## How a match is connected

1. **Lobby** — host and guest meet on a code in the Realtime Database (`lobbies/$code`).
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

The label under the match clock says which path is in use: `Direct link · 42 ms` or
`Relayed link`.

## What sets how responsive it feels

- **Delay** is `ceil((round-trip / 2 + 60 ms) / 50 ms) + 1` ticks, between 4 and 12
  (200 ms to 600 ms). The round-trip is the fastest of five pings on the data channel,
  taken by the host after the channel opens. The database fallback uses 8 ticks.
- A click is answered at once with a ring on the ground and a sound; the units start
  moving when the order's tick comes.
- If a browser's orders arrive late the other waits ("Waiting for your friend…"). A
  hidden tab stops its battle, so the friend waits until it is shown again.

## TURN (not set up yet)

Public STUN is enough for most home networks. Some mobile and office networks need a
relay (TURN) for a direct link; without one those matches use the database path. To add
one, set `VITE_TURN_URLS`, `VITE_TURN_USERNAME` and `VITE_TURN_CREDENTIAL` at build time
(see `.env.example`). The values are visible in the bundle, so use short-lived ones.

## Testing with two browsers

`scripts/mpMatch.mjs` (`npm run test:mp`) opens two Chrome windows, hosts and joins a
lobby, plays a match and reports the tick rate, the stalls, the delay and whether the two
sides stayed in sync. It needs the Auth and Database emulators and a dev server; the
header of the script lists the commands and the options for added lag, no WebRTC, a
direct link that drops mid-match, and a rematch.

Playtest lines in the console start with `[KANE] mp` (`transport`, `rtt`, `delay`,
`stall`, `failover`, `desync`).
