/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_DATABASE_URL?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_USE_EMULATORS?: string;
  /** `open` (local-dev) or `allowlist` for #/admin gate. */
  readonly VITE_ADMIN_ACCESS_MODE?: string;
  /** Optional comma-separated TURN URLs for WebRTC lockstep (e.g. turn:host:3478). */
  readonly VITE_TURN_URLS?: string;
  readonly VITE_TURN_USERNAME?: string;
  readonly VITE_TURN_CREDENTIAL?: string;
  /** `true` asks the `turnCredentials` Cloud Function for relay credentials. Off by default. */
  readonly VITE_TURN_FUNCTION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
