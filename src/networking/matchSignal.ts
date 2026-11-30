/**
 * WebRTC signaling over the match Realtime Database node. Host writes the offer;
 * guest writes the answer; each side publishes its own ICE candidates. A sessionId
 * scopes the handshake so rematches do not reuse stale SDP.
 */
import {
  get,
  onChildAdded,
  onValue,
  push,
  ref,
  remove,
  set,
  update,
  type Database,
  type Unsubscribe,
} from 'firebase/database';

export type SignalTransportMode = 'webrtc' | 'rtdb';

export interface SignalDescription {
  sdp: string;
  type: 'offer' | 'answer';
  sessionId: string;
  fromUid: string;
  at: number;
}

export interface SignalIceCandidate {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
  sessionId: string;
}

export function signalBasePath(code: string): string {
  return `matches/${code}/signal`;
}

export async function writeSignalSessionId(db: Database, code: string, sessionId: string): Promise<void> {
  await set(ref(db, `${signalBasePath(code)}/sessionId`), sessionId);
}

export async function writeSignalOffer(db: Database, code: string, offer: SignalDescription): Promise<void> {
  await set(ref(db, `${signalBasePath(code)}/offer`), offer);
}

export async function writeSignalAnswer(db: Database, code: string, answer: SignalDescription): Promise<void> {
  await set(ref(db, `${signalBasePath(code)}/answer`), answer);
}

export async function writeSignalIce(
  db: Database,
  code: string,
  uid: string,
  ice: SignalIceCandidate,
): Promise<void> {
  await push(ref(db, `${signalBasePath(code)}/ice/${uid}`), ice);
}

export async function writeSignalDcOpen(
  db: Database,
  code: string,
  uid: string,
  open: boolean,
): Promise<void> {
  await set(ref(db, `${signalBasePath(code)}/dcOpen/${uid}`), open);
}

export async function writeSignalTransport(
  db: Database,
  code: string,
  mode: SignalTransportMode,
): Promise<void> {
  await set(ref(db, `${signalBasePath(code)}/transport`), mode);
}

/** Host-published lockstep delay both peers must use for this session. */
export async function writeSignalDelayTicks(db: Database, code: string, delayTicks: number): Promise<void> {
  await set(ref(db, `${signalBasePath(code)}/delayTicks`), delayTicks);
}

/** Host publishes transport mode and delay together so guests do not race. */
export async function writeSignalTransportDecision(
  db: Database,
  code: string,
  mode: SignalTransportMode,
  delayTicks: number,
): Promise<void> {
  await update(ref(db, signalBasePath(code)), { transport: mode, delayTicks });
}

/** One-shot read of the host-agreed delay (null if missing/invalid). */
export async function readSignalDelayTicks(db: Database, code: string): Promise<number | null> {
  const snap = await get(ref(db, `${signalBasePath(code)}/delayTicks`));
  const value = snap.val();
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  return null;
}

export function watchSignalOffer(
  db: Database,
  code: string,
  sessionId: string,
  onOffer: (offer: SignalDescription) => void,
): Unsubscribe {
  return onValue(ref(db, `${signalBasePath(code)}/offer`), (snap) => {
    const value = snap.val() as SignalDescription | null;
    if (value && value.sessionId === sessionId && value.type === 'offer') onOffer(value);
  });
}

export function watchSignalAnswer(
  db: Database,
  code: string,
  sessionId: string,
  onAnswer: (answer: SignalDescription) => void,
): Unsubscribe {
  return onValue(ref(db, `${signalBasePath(code)}/answer`), (snap) => {
    const value = snap.val() as SignalDescription | null;
    if (value && value.sessionId === sessionId && value.type === 'answer') onAnswer(value);
  });
}

export function watchSignalIce(
  db: Database,
  code: string,
  peerUid: string,
  sessionId: string,
  onIce: (ice: SignalIceCandidate) => void,
): Unsubscribe {
  return onChildAdded(ref(db, `${signalBasePath(code)}/ice/${peerUid}`), (snap) => {
    const value = snap.val() as SignalIceCandidate | null;
    if (value && value.sessionId === sessionId && typeof value.candidate === 'string') onIce(value);
  });
}

export function watchSignalDcOpen(
  db: Database,
  code: string,
  uid: string,
  onChange: (open: boolean) => void,
): Unsubscribe {
  return onValue(ref(db, `${signalBasePath(code)}/dcOpen/${uid}`), (snap) => {
    onChange(snap.val() === true);
  });
}

export function watchSignalTransport(
  db: Database,
  code: string,
  onMode: (mode: SignalTransportMode) => void,
): Unsubscribe {
  return onValue(ref(db, `${signalBasePath(code)}/transport`), (snap) => {
    const value = snap.val();
    if (value === 'webrtc' || value === 'rtdb') onMode(value);
  });
}

/** Calls `onDelay` when the host publishes an agreed lockstep delay. */
export function watchSignalDelayTicks(
  db: Database,
  code: string,
  onDelay: (delayTicks: number) => void,
): Unsubscribe {
  return onValue(ref(db, `${signalBasePath(code)}/delayTicks`), (snap) => {
    const value = snap.val();
    if (typeof value === 'number' && Number.isInteger(value) && value > 0) onDelay(value);
  });
}

/** Calls `onSession` whenever the host's signaling session id changes. */
export function watchSignalSessionId(
  db: Database,
  code: string,
  onSession: (sessionId: string) => void,
): Unsubscribe {
  return onValue(ref(db, `${signalBasePath(code)}/sessionId`), (snap) => {
    const value = snap.val();
    if (typeof value === 'string' && value.length > 0) onSession(value);
  });
}

/**
 * Clears host-owned signaling fields so a rematch cannot reuse a stale transport
 * decision. ICE/dcOpen under each uid are left for that uid to overwrite; session
 * filters ignore them when sessionId changes.
 */
export async function clearMatchSignal(db: Database, code: string): Promise<void> {
  const base = signalBasePath(code);
  await Promise.all([
    remove(ref(db, `${base}/transport`)).catch(() => undefined),
    remove(ref(db, `${base}/delayTicks`)).catch(() => undefined),
    remove(ref(db, `${base}/offer`)).catch(() => undefined),
    remove(ref(db, `${base}/answer`)).catch(() => undefined),
    remove(ref(db, `${base}/sessionId`)).catch(() => undefined),
  ]);
}
