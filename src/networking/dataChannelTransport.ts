/**
 * LockstepTransport over a reliable, ordered WebRTC data channel. Wire frames are
 * small JSON messages. Sends are serialized so a ready frontier never races ahead of
 * its command payload on the channel (same contract as the RTDB match channel).
 *
 * The channel does not keep what it delivered, so the transport is created as soon as
 * the channel opens and holds each kind of message until a listener for it is added.
 * Otherwise an order the friend sends before this side finishes negotiating is lost.
 */
import type { BattleCommand } from '../gameplay/battlefield/battlefieldCommands';
import type { LockstepReady, LockstepTransport } from './lockstep';

export type LockstepWire =
  | { k: 'o'; t: number; c: BattleCommand[] }
  | { k: 'r'; t: number; c: number[] }
  | { k: 'h'; t: number; h: string };

export type DataChannelLike = {
  readyState: string;
  send(data: string): void;
  addEventListener(type: 'message', listener: (ev: { data: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (ev: { data: unknown }) => void): void;
};

type OrderListener = (tick: number, commands: BattleCommand[] | null) => void;
type ReadyListener = (ready: LockstepReady) => void;
type HashListener = (tick: number, hash: string) => void;

export function parseLockstepWire(raw: unknown): LockstepWire | null {
  if (typeof raw !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const msg = parsed as { k?: unknown; t?: unknown; c?: unknown; h?: unknown };
  if (typeof msg.t !== 'number' || !Number.isFinite(msg.t)) return null;
  if (msg.k === 'o') {
    if (!Array.isArray(msg.c)) return null;
    return { k: 'o', t: msg.t, c: msg.c as BattleCommand[] };
  }
  if (msg.k === 'r') {
    const c = Array.isArray(msg.c)
      ? msg.c.filter((tick): tick is number => typeof tick === 'number' && Number.isFinite(tick))
      : [];
    return { k: 'r', t: msg.t, c };
  }
  if (msg.k === 'h' && typeof msg.h === 'string') {
    return { k: 'h', t: msg.t, h: msg.h };
  }
  return null;
}

/** Builds a LockstepTransport that speaks the lockstep wire protocol on `channel`. */
export function createDataChannelTransport(channel: DataChannelLike): LockstepTransport {
  const orderListeners = new Set<OrderListener>();
  const readyListeners = new Set<ReadyListener>();
  const hashListeners = new Set<HashListener>();

  let writeChain: Promise<void> = Promise.resolve();
  let pendingCmdTicks: number[] = [];
  let readySent = -1;

  /** Messages that arrived before a listener for their kind was added, oldest first. */
  let heldOrders: Array<[number, BattleCommand[] | null]> = [];
  let heldReady: LockstepReady[] = [];
  let heldHashes: Array<[number, string]> = [];
  const HELD_MAX = 512;

  const emitOrders = (tick: number, commands: BattleCommand[] | null): void => {
    if (orderListeners.size === 0) {
      if (heldOrders.length < HELD_MAX) heldOrders.push([tick, commands]);
      return;
    }
    for (const listener of orderListeners) listener(tick, commands);
  };
  const emitReady = (ready: LockstepReady): void => {
    if (readyListeners.size === 0) {
      // Only the furthest frontier matters, but each one lists its own command ticks.
      if (heldReady.length < HELD_MAX) heldReady.push(ready);
      return;
    }
    for (const listener of readyListeners) listener(ready);
  };
  const emitHash = (tick: number, hash: string): void => {
    if (hashListeners.size === 0) {
      if (heldHashes.length < HELD_MAX) heldHashes.push([tick, hash]);
      return;
    }
    for (const listener of hashListeners) listener(tick, hash);
  };

  const enqueue = (work: () => void): void => {
    writeChain = writeChain.then(() => {
      work();
    });
  };

  const sendJson = (wire: LockstepWire): void => {
    if (channel.readyState !== 'open') return;
    channel.send(JSON.stringify(wire));
  };

  const flushReady = (tick: number): void => {
    if (tick < readySent) return;
    const c = pendingCmdTicks.filter((t) => t <= tick);
    pendingCmdTicks = pendingCmdTicks.filter((t) => t > tick);
    readySent = tick;
    sendJson({ k: 'r', t: tick, c });
  };

  const onMessage = (ev: { data: unknown }): void => {
    const wire = parseLockstepWire(ev.data);
    if (!wire) {
      // Corrupt order frame → poison lockstep instead of stalling forever.
      if (typeof ev.data === 'string') {
        try {
          const parsed: unknown = JSON.parse(ev.data);
          if (parsed && typeof parsed === 'object') {
            const msg = parsed as { k?: unknown; t?: unknown };
            if (msg.k === 'o' && typeof msg.t === 'number' && Number.isFinite(msg.t)) {
              emitOrders(msg.t, null);
            }
          }
        } catch {
          /* ignore non-JSON */
        }
      }
      return;
    }
    if (wire.k === 'o') {
      emitOrders(wire.t, wire.c.length === 0 ? null : wire.c);
      return;
    }
    if (wire.k === 'r') {
      emitReady({ t: wire.t, c: wire.c });
      return;
    }
    emitHash(wire.t, wire.h);
  };

  channel.addEventListener('message', onMessage);

  return {
    sendOrders(tick, commands) {
      enqueue(() => {
        sendJson({ k: 'o', t: tick, c: [...commands] });
        pendingCmdTicks.push(tick);
        flushReady(tick);
      });
    },
    onPeerOrders(listener) {
      orderListeners.add(listener);
      const held = heldOrders;
      heldOrders = [];
      for (const [tick, commands] of held) listener(tick, commands);
      return () => orderListeners.delete(listener);
    },
    sendReady(ready) {
      enqueue(() => {
        flushReady(ready.t);
      });
    },
    onPeerReady(listener) {
      readyListeners.add(listener);
      const held = heldReady;
      heldReady = [];
      for (const ready of held) listener(ready);
      return () => readyListeners.delete(listener);
    },
    sendHash(tick, hash) {
      enqueue(() => {
        sendJson({ k: 'h', t: tick, h: hash });
      });
    },
    onPeerHash(listener) {
      hashListeners.add(listener);
      const held = heldHashes;
      heldHashes = [];
      for (const [tick, hash] of held) listener(tick, hash);
      return () => hashListeners.delete(listener);
    },
    pruneThrough() {
      /* ephemeral channel — nothing to prune */
    },
  };
}
