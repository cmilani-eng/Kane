import { expect, it, vi } from 'vitest';

const user = { uid: 'u1', displayName: null, email: 'a@example.com', isAnonymous: false, providerData: [{ providerId: 'password' }] };
const sendEmailVerification = vi.hoisted(() => vi.fn(() => Promise.reject(new Error('no mail today'))));
vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: () => Promise.resolve({ user }),
  sendEmailVerification,
}));
vi.mock('./app', () => ({ getFirebaseAuth: () => ({ currentUser: null }), isFirebaseSdkReady: () => true }));
vi.mock('../social/accountWatch', () => ({ startAccountWatch: () => undefined }));

import { signUpWithEmail } from './auth';

it('sends a confirmation email, and signs the player up even when that fails', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect(await signUpWithEmail(' a@example.com ', 'secret123')).toMatchObject({ uid: 'u1', provider: 'email' });
  expect(sendEmailVerification).toHaveBeenCalledWith(user);
});
