/** Skate Rush 3 — Extreme is nearly impossible, but can be beaten. What is proved: skateFairness.testkit.ts. */
import { describeFairness } from './skateFairness.testkit';

// Less room for a person than on any other level: 67 ms of slack on a press, half a second between
// spawns, 0.32 s of warning, and reactions of 0.15 s.
describeFairness('extreme', { grid: 4, breathing: 30, warning: 19, reaction: 9 });
