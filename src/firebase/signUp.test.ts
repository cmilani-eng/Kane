import { FirebaseError } from 'firebase/app';
import { beforeEach, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => {
  const user = (uid: string, provider: string) => ({ uid, displayName: 'Guest', email: 'ann@example.com', isAnonymous: false, providerData: [{ providerId: provider }] });
  return {
    auth: { currentUser: null as { isAnonymous: boolean } | null },
    byEmail: user('mail', 'password'),
    known: user('known', 'google.com'),
    sendEmailVerification: vi.fn(() => Promise.reject(new Error('no mail today'))),
    linkWithPopup: vi.fn(),
    signInWithPopup: vi.fn(),
    credentialFromError: vi.fn(),
  };
});
vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: () => Promise.resolve({ user: fake.byEmail }),
  sendEmailVerification: fake.sendEmailVerification,
  linkWithPopup: fake.linkWithPopup,
  signInWithPopup: fake.signInWithPopup,
  signInWithCredential: () => Promise.resolve({ user: fake.known }),
  GoogleAuthProvider: class {
    static credentialFromError = fake.credentialFromError;
  },
}));
vi.mock('./app', () => ({ getFirebaseAuth: () => fake.auth, isFirebaseSdkReady: () => true }));
vi.mock('../social/accountWatch', () => ({ startAccountWatch: () => undefined }));

import { isCloudAccount, signInWithGoogle, signUpWithEmail } from './auth';

beforeEach(() => {
  fake.auth.currentUser = null;
  fake.credentialFromError.mockReturnValue(null);
});

it('sends a confirmation email, and signs the player up even when that fails', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect(await signUpWithEmail(' ann@example.com ', 'secret123')).toMatchObject({ uid: 'mail', provider: 'email', displayName: 'ann' });
  expect(fake.sendEmailVerification).toHaveBeenCalledWith(fake.byEmail);
});

it('counts a Google account as a real one, so its progress is saved', async () => {
  fake.signInWithPopup.mockResolvedValue({ user: fake.known });
  const user = await signInWithGoogle();
  expect(user).toMatchObject({ uid: 'known', provider: 'google' });
  expect(isCloudAccount(user)).toBe(true);
});

it('logs a guest in to the account their Google address already has', async () => {
  fake.auth.currentUser = { isAnonymous: true };
  fake.linkWithPopup.mockRejectedValue(new FirebaseError('auth/credential-already-in-use', 'taken'));
  fake.credentialFromError.mockReturnValue({});
  expect(await signInWithGoogle()).toMatchObject({ uid: 'known' });
});

it('says nothing when the Google window is closed, and passes on a real failure', async () => {
  fake.signInWithPopup.mockRejectedValue(new FirebaseError('auth/popup-closed-by-user', 'closed'));
  expect(await signInWithGoogle()).toBeNull();
  fake.signInWithPopup.mockRejectedValue(new FirebaseError('auth/popup-blocked', 'blocked'));
  await expect(signInWithGoogle()).rejects.toThrow('blocked');
});
