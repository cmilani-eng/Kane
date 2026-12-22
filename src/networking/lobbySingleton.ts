/**
 * Shared lobby stub instance — mirrors Firebase foundation singleton.
 */
import { getFirebaseAuth } from '../firebase/app';
import { signInAsGuest } from '../firebase/auth';
import { getFirebaseFoundation } from '../firebase/foundation';
import { getRealtimeLobbies } from './lobbyRealtime';
import { createLobbySession, type LobbySession } from './lobbySession';
import { createLobbyStub, type LobbyStub } from './lobbyStub';

let lobby: LobbyStub | null = null;
let session: LobbySession | null = null;

export function getLobbyStub(): LobbyStub {
  if (!lobby) {
    lobby = createLobbyStub(getFirebaseFoundation().auth);
  }
  return lobby;
}

/** The friend-lobby panel's session, on the live lobbies when Firebase is configured. */
export function getLobbySession(): LobbySession {
  if (!session) {
    session = createLobbySession({
      lobbies: getRealtimeLobbies(),
      signIn: async () => {
        try {
          // Keep whoever is signed in: a guest sign-in would replace an email account.
          const auth = getFirebaseAuth();
          await auth?.authStateReady();
          return auth?.currentUser?.uid ?? (await signInAsGuest()).uid;
        } catch {
          return null;
        }
      },
    });
  }
  return session;
}
