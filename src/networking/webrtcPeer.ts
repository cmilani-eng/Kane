/**
 * Two-player WebRTC peer for lockstep. The host creates the offer and the data
 * channel; the guest answers. Signaling rides Firebase RTDB via matchSignal helpers.
 */
import type { Database } from 'firebase/database';
import {
  watchSignalAnswer,
  watchSignalIce,
  watchSignalOffer,
  writeSignalAnswer,
  writeSignalIce,
  writeSignalOffer,
  type SignalDescription,
  type SignalIceCandidate,
} from './matchSignal';

/**
 * Default STUN — enough for many friend lobbies. Prefer `loadIceServers()` so
 * optional TURN from `VITE_TURN_*` is included when configured.
 */
export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export type PeerConnectionFactory = (config: RTCConfiguration) => RTCPeerConnection;

export interface WebrtcPeerOptions {
  db: Database;
  code: string;
  role: 'host' | 'guest';
  uid: string;
  peerUid: string;
  sessionId: string;
  iceServers?: RTCIceServer[];
  createPeerConnection?: PeerConnectionFactory;
}

export interface WebrtcPeerHandle {
  /** Resolves with the open lockstep data channel, or rejects/never if negotiation fails. */
  whenOpen: Promise<RTCDataChannel>;
  /**
   * Calls `listener` once if the link is lost after it opened: the channel closed or
   * errored, or the connection went `disconnected` / `failed`. Not called for `close()`.
   */
  onLost(listener: (reason: string) => void): void;
  /** True if the link in use right now goes through a TURN relay server. */
  usesRelay(): Promise<boolean>;
  close(): void;
}

type IceStat = { id?: string; type?: string; [key: string]: unknown };

/** Reads a connection's stats: does the candidate pair in use go through a TURN relay? */
export function pairUsesRelay(stats: Iterable<IceStat>): boolean {
  const byId = new Map<unknown, IceStat>();
  for (const stat of stats) byId.set(stat.id, stat);
  const all = [...byId.values()];
  // Chromium and Safari name the pair on the transport; Firefox marks the pair `selected`.
  const named = all.find((s) => s.type === 'transport' && s.selectedCandidatePairId)?.selectedCandidatePairId;
  const pair =
    byId.get(named) ??
    all.find((s) => s.type === 'candidate-pair' && (s.selected || (s.nominated && s.state === 'succeeded')));
  if (!pair) return false;
  return [pair.localCandidateId, pair.remoteCandidateId].some((id) => byId.get(id)?.candidateType === 'relay');
}

function icePayload(sessionId: string, event: RTCPeerConnectionIceEvent): SignalIceCandidate | null {
  const candidate = event.candidate;
  if (!candidate) return null;
  return {
    candidate: candidate.candidate,
    sdpMid: candidate.sdpMid,
    sdpMLineIndex: candidate.sdpMLineIndex,
    sessionId,
  };
}

/**
 * Starts host/guest WebRTC negotiation for one match session. Callers should race
 * `whenOpen` against a timeout and fall back to RTDB when it does not resolve.
 */
export function startWebrtcPeer(options: WebrtcPeerOptions): WebrtcPeerHandle {
  const {
    db,
    code,
    role,
    uid,
    peerUid,
    sessionId,
    iceServers = DEFAULT_ICE_SERVERS,
    createPeerConnection = (config) => new RTCPeerConnection(config),
  } = options;

  const pc = createPeerConnection({ iceServers });
  const stops: Array<() => void> = [];
  let closed = false;
  let channel: RTCDataChannel | null = null;

  let resolveOpen: (dc: RTCDataChannel) => void = () => undefined;
  let rejectOpen: (error: unknown) => void = () => undefined;
  const whenOpen = new Promise<RTCDataChannel>((resolve, reject) => {
    resolveOpen = resolve;
    rejectOpen = reject;
  });

  const lostListeners: Array<(reason: string) => void> = [];
  let lost = false;
  const reportLost = (reason: string): void => {
    // Only a link that was open can be lost; before that it is a failed negotiation.
    if (closed || lost || !channel) return;
    lost = true;
    for (const listener of lostListeners) listener(reason);
  };

  const settleOpen = (dc: RTCDataChannel): void => {
    if (closed) return;
    const finish = (): void => {
      if (closed) return;
      channel = dc;
      dc.addEventListener('close', () => reportLost('channel-closed'));
      dc.addEventListener('error', () => reportLost('channel-error'));
      resolveOpen(dc);
    };
    if (dc.readyState === 'open') finish();
    else dc.addEventListener('open', finish, { once: true });
  };

  pc.onicecandidate = (event) => {
    const payload = icePayload(sessionId, event);
    if (!payload) return;
    void writeSignalIce(db, code, uid, payload);
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
      rejectOpen(new Error(`webrtc ${pc.connectionState}`));
    }
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      reportLost(`connection-${pc.connectionState}`);
    }
  };

  stops.push(
    watchSignalIce(db, code, peerUid, sessionId, (ice) => {
      void pc
        .addIceCandidate({
          candidate: ice.candidate,
          sdpMid: ice.sdpMid,
          sdpMLineIndex: ice.sdpMLineIndex,
        })
        .catch(() => {
          /* candidate may arrive before remote description */
        });
    }),
  );

  if (role === 'host') {
    const dc = pc.createDataChannel('lockstep', { ordered: true });
    settleOpen(dc);
    void (async () => {
      try {
        // sessionId is written by createMatchTransport before negotiation starts.
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        const local = pc.localDescription;
        if (!local?.sdp) throw new Error('missing local offer');
        const payload: SignalDescription = {
          sdp: local.sdp,
          type: 'offer',
          sessionId,
          fromUid: uid,
          at: Date.now(),
        };
        await writeSignalOffer(db, code, payload);
      } catch (error) {
        rejectOpen(error);
      }
    })();
    stops.push(
      watchSignalAnswer(db, code, sessionId, (answer) => {
        if (pc.currentRemoteDescription) return;
        void pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp }).catch(rejectOpen);
      }),
    );
  } else {
    pc.ondatachannel = (event) => {
      if (event.channel.label !== 'lockstep') return;
      settleOpen(event.channel);
    };
    stops.push(
      watchSignalOffer(db, code, sessionId, (offer) => {
        if (pc.currentRemoteDescription) return;
        void (async () => {
          try {
            await pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            const local = pc.localDescription;
            if (!local?.sdp) throw new Error('missing local answer');
            await writeSignalAnswer(db, code, {
              sdp: local.sdp,
              type: 'answer',
              sessionId,
              fromUid: uid,
              at: Date.now(),
            });
          } catch (error) {
            rejectOpen(error);
          }
        })();
      }),
    );
  }

  // A caller that stops waiting must not leave an unhandled rejection behind.
  whenOpen.catch(() => undefined);

  return {
    whenOpen,
    onLost(listener) {
      lostListeners.push(listener);
    },
    async usesRelay() {
      try {
        const report = await pc.getStats();
        const stats: IceStat[] = [];
        report.forEach((stat: IceStat) => stats.push(stat));
        return pairUsesRelay(stats);
      } catch {
        return false;
      }
    },
    close() {
      if (closed) return;
      closed = true;
      for (const stop of stops) stop();
      try {
        channel?.close();
      } catch {
        /* ignore */
      }
      try {
        pc.close();
      } catch {
        /* ignore */
      }
      rejectOpen(new Error('webrtc closed'));
    },
  };
}
