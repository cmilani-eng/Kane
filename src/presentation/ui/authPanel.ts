/**
 * Email/password and Google auth sheet — DOM overlay (reliable mobile inputs).
 * Modes: login | signup | reset. Guest continue optional for Start Game gate
 * (Firebase anonymous when SDK configured; local-only fallback otherwise).
 * Visual language matches Friend lobby + Stats (navy / gold / cream).
 */
import { BRAND } from '../../config/brand';
import { flags } from '../../config/flags';
import {
  authErrorMessage,
  resetPassword,
  signInAsGuest,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../../firebase/auth';
import { isFirebaseSdkReady } from '../../firebase/app';
import { bootstrapCloudAccount } from '../../firebase/cloudProgression';
import type { KaneAuthUser } from '../../firebase/types';
import { t } from '../../i18n';
import { playSfx } from '../audio/sfx';
import { keepFromPhaser } from './hubSheet';

export type AuthPanelMode = 'login' | 'signup' | 'reset';

export interface AuthPanelOpts {
  /** Initial mode. */
  mode?: AuthPanelMode;
  /** Show guest continue for Start Game gate. */
  allowGuest?: boolean;
  onAuthed: (user: KaneAuthUser) => void;
  /** Local-only guest when Firebase env is missing (or anonymous sign-in fails). */
  onGuest?: () => void;
  onClose: () => void;
}

const ROOT_ID = 'kane-auth-panel';
const ROOT_CLASS = [
  'fixed inset-0 z-[10000] flex items-center justify-center bg-kane-scrim p-4 font-sans',
  'short:items-start short:overflow-auto short:px-3 short:py-2',
].join(' ');
const CARD_CLASS = [
  'relative box-border w-[min(400px,100%)] rounded-[28px] border border-white/10',
  'bg-[linear-gradient(145deg,#12253c,#081221)] px-7 pt-7 pb-6 text-kane-ink',
  'shadow-[0_24px_80px_rgba(0,0,0,0.45)]',
  'short:w-[min(720px,100%)] short:rounded-[20px] short:px-4 short:pt-3 short:pb-2.5',
].join(' ');
const LABEL = 'mt-2.5 mb-1 block text-[11px] text-kane-muted short:mt-1 short:mb-0.5';
const INPUT = [
  'box-border w-full rounded-xs border border-kane-slate bg-kane-deep px-3 py-2.5 text-[15px]',
  'text-kane-parchment focus:outline-1 focus:outline-kane-gold short:px-2.5 short:py-[7px]',
].join(' ');
const BUTTON = 'cursor-pointer border-none font-sans disabled:cursor-wait disabled:opacity-55';
const BIG_BUTTON = `${BUTTON} min-h-12 px-3.5 py-[11px] text-center leading-[1.25] whitespace-normal short:flex-[1_1_140px]`;
const PRIMARY = `${BIG_BUTTON} rounded-[14px] bg-[#9dff6a] text-sm font-black uppercase text-[#06121f] shadow-[0_5px_0_#4a9a2c] hover:brightness-110`;
const GHOST = `${BIG_BUTTON} bg-kane-slate text-[13px] text-kane-parchment`;
const GOOGLE = `${BIG_BUTTON} mt-1.5 flex short:mt-0 items-center justify-center gap-2.5 rounded-[14px] bg-white text-sm font-bold text-[#1f1f1f] hover:brightness-95`;
const GOOGLE_G = `<svg class="size-[18px]" viewBox="0 0 48 48" aria-hidden="true">
  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
</svg>`;
const LINKISH = `${BUTTON} bg-transparent p-1.5 text-xs/normal text-kane-ice`;

function destroy(): void {
  document.getElementById(ROOT_ID)?.remove();
}

function typed(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';
}

export function showAuthPanel(opts: AuthPanelOpts): void {
  destroy();
  playSfx('ui');

  let mode: AuthPanelMode = opts.mode ?? 'login';
  let busy = false;
  let showPass = false;

  const root = document.createElement('div');
  root.id = ROOT_ID;
  root.className = ROOT_CLASS;
  root.innerHTML = `
    <div class="${CARD_CLASS}" role="dialog" aria-modal="true" aria-labelledby="kane-auth-title">
      <div class="mt-1 mb-0.5 text-center font-kane-serif text-[13px] font-bold tracking-[0.04em] text-kane-gold">${BRAND.name}</div>
      <h2 class="mb-1 text-center font-kane-serif text-[26px] text-kane-cream short:m-0 short:text-xl/normal" id="kane-auth-title">Account</h2>
      <p class="mb-3.5 text-center text-[13px] text-kane-muted short:mb-1.5" id="kane-auth-sub"></p>
      <div id="kane-auth-fields"></div>
      <p class="mt-2.5 min-h-[18px] text-center text-xs/normal text-kane-danger" id="kane-auth-err" hidden></p>
      <p class="mt-2.5 min-h-[18px] text-center text-xs/normal text-kane-teal" id="kane-auth-ok" hidden></p>
      <div class="mt-3.5 flex flex-col gap-2 short:mt-2 short:flex-row short:flex-wrap short:items-center" id="kane-auth-actions"></div>
      <p class="mt-2.5 text-center text-[11px] text-kane-quiet short:mt-1.5" id="kane-auth-quiet"></p>
    </div>
  `;
  keepFromPhaser(root);
  document.body.appendChild(root);

  const titleEl = root.querySelector('#kane-auth-title') as HTMLElement;
  const subEl = root.querySelector('#kane-auth-sub') as HTMLElement;
  const fieldsEl = root.querySelector('#kane-auth-fields') as HTMLElement;
  const errEl = root.querySelector('#kane-auth-err') as HTMLElement;
  const okEl = root.querySelector('#kane-auth-ok') as HTMLElement;
  const actionsEl = root.querySelector('#kane-auth-actions') as HTMLElement;
  const quietEl = root.querySelector('#kane-auth-quiet') as HTMLElement;

  const setErr = (msg: string | null): void => {
    if (!msg) {
      errEl.hidden = true;
      errEl.textContent = '';
      return;
    }
    errEl.hidden = false;
    errEl.textContent = msg;
    okEl.hidden = true;
  };
  const setOk = (msg: string | null): void => {
    if (!msg) {
      okEl.hidden = true;
      okEl.textContent = '';
      return;
    }
    okEl.hidden = false;
    okEl.textContent = msg;
    errEl.hidden = true;
  };

  const render = (): void => {
    const sdk = isFirebaseSdkReady();
    setErr(null);
    setOk(null);

    if (mode === 'login') {
      titleEl.textContent = t('auth.login');
      subEl.textContent = sdk ? t('auth.loginSub') : t('auth.loginSubLocal');
      quietEl.textContent = t('auth.skins');
    } else if (mode === 'signup') {
      titleEl.textContent = t('auth.signup');
      subEl.textContent = t('auth.signupSub');
      quietEl.textContent = t('auth.age');
    } else {
      titleEl.textContent = t('auth.reset');
      subEl.textContent = t('auth.resetSub');
      quietEl.textContent = '';
    }

    const kept = ['kane-auth-name', 'kane-auth-email', 'kane-auth-pass'].map((id) => [id, typed(id)] as const);
    fieldsEl.innerHTML = '';
    if (mode === 'signup') {
      fieldsEl.innerHTML += `
        <label class="${LABEL}" for="kane-auth-name">${t('auth.displayName')}</label>
        <input class="${INPUT}" id="kane-auth-name" type="text" maxlength="32" autocomplete="nickname" placeholder="${t('auth.displayPlaceholder')}" />
      `;
    }
    fieldsEl.innerHTML += `
      <label class="${LABEL}" for="kane-auth-email">${t('auth.email')}</label>
      <input class="${INPUT}" id="kane-auth-email" type="email" autocomplete="email" required />
    `;
    if (mode !== 'reset') {
      fieldsEl.innerHTML += `
        <label class="${LABEL}" for="kane-auth-pass">${t('auth.password')}</label>
        <div class="relative">
          <input class="${INPUT} pr-20 short:pr-20 [&::-ms-reveal]:hidden" id="kane-auth-pass" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" autocapitalize="off" spellcheck="false" minlength="6" required />
          <button class="${BUTTON} absolute inset-y-0 right-0 bg-transparent px-3 text-xs font-bold text-kane-ice" id="kane-auth-show" type="button"></button>
        </div>
      `;
    }

    for (const [id, value] of kept) {
      const input = document.getElementById(id) as HTMLInputElement | null;
      if (input) input.value = value;
    }
    const show = document.getElementById('kane-auth-show');
    if (show) {
      const paint = (): void => {
        (document.getElementById('kane-auth-pass') as HTMLInputElement).type = showPass ? 'text' : 'password';
        show.textContent = t(showPass ? 'auth.hide' : 'auth.show');
        show.setAttribute('aria-label', `${show.textContent} ${t('auth.password')}`);
      };
      show.onclick = () => {
        showPass = !showPass;
        paint();
      };
      paint();
    }

    actionsEl.innerHTML = '';
    const primary = document.createElement('button');
    primary.type = 'button';
    primary.className = PRIMARY;
    primary.textContent = busy
      ? t('account.loading')
      : mode === 'login' ? t('auth.login') : mode === 'signup' ? t('auth.signup') : t('auth.sendReset');
    primary.disabled = !sdk || busy;
    primary.onclick = () => void submit();
    actionsEl.appendChild(primary);

    if (mode !== 'reset') {
      const google = document.createElement('button');
      google.type = 'button';
      google.className = GOOGLE;
      google.innerHTML = `${GOOGLE_G}<span>${t('auth.google')}</span>`;
      google.disabled = !sdk || busy || !flags.firebaseAuthUi;
      google.onclick = () => void continueWithGoogle();
      actionsEl.appendChild(google);
    }

    if (opts.allowGuest && (opts.onGuest || sdk)) {
      const guest = document.createElement('button');
      guest.type = 'button';
      guest.className = GHOST;
      guest.disabled = busy;
      guest.textContent = sdk ? t('auth.guest') : t('auth.guestLocal');
      guest.onclick = () => void continueAsGuest();
      actionsEl.appendChild(guest);
    }

    const row = document.createElement('div');
    row.className = 'flex justify-between gap-2 short:m-0 short:flex-[1_1_100%]';
    if (mode === 'login') {
      const toSignup = document.createElement('button');
      toSignup.type = 'button';
      toSignup.className = LINKISH;
      toSignup.textContent = t('auth.signup');
      toSignup.onclick = () => {
        mode = 'signup';
        render();
      };
      const toReset = document.createElement('button');
      toReset.type = 'button';
      toReset.className = LINKISH;
      toReset.textContent = t('auth.forgot');
      toReset.onclick = () => {
        mode = 'reset';
        render();
      };
      row.append(toSignup, toReset);
    } else {
      const toLogin = document.createElement('button');
      toLogin.type = 'button';
      toLogin.className = LINKISH;
      toLogin.textContent = t('auth.back');
      toLogin.onclick = () => {
        mode = 'login';
        render();
      };
      row.appendChild(toLogin);
    }
    actionsEl.appendChild(row);

    const close = document.createElement('button');
    close.type = 'button';
    close.className = GHOST;
    close.textContent = t('auth.cancel');
    close.onclick = () => {
      playSfx('ui');
      destroy();
      opts.onClose();
    };
    actionsEl.appendChild(close);

    if (!flags.firebaseAuthUi) {
      setErr(t('auth.disabled'));
      primary.disabled = true;
    }
  };

  const continueAsGuest = async (): Promise<void> => {
    if (busy) return;
    playSfx('ui');
    if (!isFirebaseSdkReady()) {
      destroy();
      opts.onGuest?.();
      return;
    }
    busy = true;
    render();
    try {
      const user = await signInAsGuest();
      await bootstrapCloudAccount(user);
      destroy();
      opts.onAuthed(user);
    } catch (err) {
      console.warn('[KANE] anonymous guest failed; falling back to local', err);
      busy = false;
      if (opts.onGuest) {
        destroy();
        opts.onGuest();
        return;
      }
      render();
      setErr(authErrorMessage(err));
    }
  };

  const finish = async (user: KaneAuthUser): Promise<void> => {
    await bootstrapCloudAccount(user);
    playSfx('ui');
    destroy();
    opts.onAuthed(user);
  };

  const continueWithGoogle = async (): Promise<void> => {
    if (busy) return;
    setErr(null);
    try {
      // The form stays usable meanwhile: Firebase notices a closed Google window only after some seconds.
      const user = await signInWithGoogle();
      if (!user || !root.isConnected) return;
      busy = true;
      render();
      await finish(user);
    } catch (err) {
      setErr(authErrorMessage(err));
    }
  };

  const submit = async (): Promise<void> => {
    if (busy) return;
    const email = typed('kane-auth-email');
    const pass = typed('kane-auth-pass');
    const name = typed('kane-auth-name');
    busy = true;
    render();
    try {
      if (mode === 'reset') {
        await resetPassword(email);
        busy = false;
        const msg = t('auth.resetSent');
        render();
        setOk(msg);
        return;
      }
      const user =
        mode === 'signup'
          ? await signUpWithEmail(email, pass, name)
          : await signInWithEmail(email, pass);
      await finish(user);
    } catch (err) {
      busy = false;
      render();
      setErr(authErrorMessage(err));
    }
  };

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      destroy();
      opts.onClose();
    }
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) void submit(); // on a button, Enter presses that button
  });

  render();
}

export function hideAuthPanel(): void {
  destroy();
}
