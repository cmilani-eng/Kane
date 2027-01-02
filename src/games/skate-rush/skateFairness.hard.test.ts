/** Skate Rush 3 — Hard can be beaten. What is proved: skateFairness.testkit.ts. */
import { describeFairness } from './skateFairness.testkit';

// 100 ms of slack on each press, 0.67 s between spawns, 0.35 s of warning, and reactions of 0.18 s.
describeFairness('hard', { grid: 6, breathing: 40, warning: 21, reaction: 11 });
