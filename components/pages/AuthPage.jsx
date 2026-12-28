'use client';
/* LIMITRA, Authentication (sign in / sign up / forgot / OTP) — ported from legacy/pages-auth.jsx */
import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { Icon, Logo } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { SocialMark } from '@/components/ui/SocialMark';
import { FormAlert } from '@/components/forms/Shared';
import { authApi, contentApi, myMicrostoreApi, myCelebrityStoreApi } from '@/lib/api/endpoints';
import { AUTH_MODAL_CONTENT_SLUG, DEFAULT_AUTH_MODAL, parseAuthModal } from '@/lib/heroSlides';
import { ApiError } from '@/lib/api/client';
import { fieldErrorsFrom, messageFrom } from '@/lib/api/errors';
import { hasAnyAdminAccess, hasAffiliateAccess, firstPermittedAdminPath } from '@/lib/auth/permissions';

function AuthField({ label, type = 'text', value, onChange, err, placeholder, icon, leading, prefix, right, onRight }) {
  return (
    <div className="field">
      <div className={'auth-input' + (err ? ' err' : '')}>
        {leading ? <span className="ai-ic" style={{ display: 'grid', placeItems: 'center' }}>{leading}</span> : icon && <Icon name={icon} size={18} className="ai-ic" />}
        {prefix && <span className="ai-prefix">{prefix}</span>}
        <input type={type} value={value} placeholder={label} aria-label={label} onChange={(e) => onChange(e.target.value)} style={prefix ? { paddingLeft: 0 } : null} />
        {right && <button type="button" className="ai-right" onClick={onRight}>{right}</button>}
      </div>
      {err && <span className="err-msg">{err}</span>}
    </div>);

}

/* identifier methods, email plus four social handles */
const ID_METHODS = {
  email: { label: 'Email address', icon: 'mail', type: 'email', ph: 'you@email.com' },
  WhatsApp: { label: 'WhatsApp number', glyph: true, type: 'tel', ph: '+234 800 000 0000' },
  Facebook: { label: 'Facebook username', glyph: true, ph: 'your.username' },
  Instagram: { label: 'Instagram handle', glyph: true, prefix: '@', ph: 'yourhandle' },
  X: { label: 'X (Twitter) handle', glyph: true, prefix: '@', ph: 'yourhandle' }
};
const SOCIAL_KEYS = ['Facebook'];

export function OtpInput({ onChange }) {
  const [vals, setVals] = useState(['', '', '', '', '', '']);
  const refs = useRef([]);
  // Distributes `digits` across the boxes starting at `from`, focuses the
  // next empty one (or the last box once full) and reports the joined code.
  const fill = (from, digits) => {
    const n = [...vals];
    let idx = from;
    for (const ch of digits) {
      if (idx > 5) break;
      n[idx] = ch;
      idx++;
    }
    setVals(n);
    onChange?.(n.join(''));
    refs.current[Math.min(idx, 5)]?.focus();
  };
  const set = (i, v) => {
    const digits = v.replace(/\D/g, '');
    if (digits.length > 1) { fill(i, digits); return; } // autofill can land more than one char at once
    const n = [...vals];
    n[i] = digits;
    setVals(n);
    if (digits && i < 5) refs.current[i + 1]?.focus();
    onChange?.(n.join(''));
  };
  const key = (i, e) => {if (e.key === 'Backspace' && !vals[i] && i > 0) refs.current[i - 1]?.focus();};
  // maxLength=1 below makes the browser truncate a pasted code down to a
  // single character before React ever sees it — pulling the full clipboard
  // text here instead is what actually lets pasting a 6-digit code work.
  const paste = (i, e) => {
    const digits = (e.clipboardData?.getData('text') || '').replace(/\D/g, '');
    if (!digits) return;
    e.preventDefault();
    fill(i, digits);
  };
  return (
    <div className="otp-row">
      {vals.map((v, i) =>
      <input key={i} ref={(el) => refs.current[i] = el} className={'otp-box' + (v ? ' filled' : '')} inputMode="numeric" maxLength={1} value={v} onChange={(e) => set(i, e.target.value)} onKeyDown={(e) => key(i, e)} onPaste={(e) => paste(i, e)} autoFocus={i === 0} />
      )}
    </div>);

}

export function AuthPage({ mode = 'signin' }) {
  const { go, toast, refreshUser, user, isAuthenticated, authLoading } = useStore();
  const [m, setM] = useState(mode);
  const [authImg, setAuthImg] = useState(DEFAULT_AUTH_MODAL.img);
  useEffect(() => {
    let active = true;
    contentApi.page(AUTH_MODAL_CONTENT_SLUG)
      .then((entry) => {
        if (active && entry) setAuthImg(parseAuthModal(entry).img);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const [otpFrom, setOtpFrom] = useState('signup');
  const [idm, setIdm] = useState('email'); // identifier method
  const [f, setF] = useState({ name: '', id: '', pass: '', confirm: '' });
  const [errs, setErrs] = useState({});
  const [formError, setFormError] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resend, setResend] = useState(28);
  const [otp, setOtp] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');

  // Admin/affiliate are flagged on the user object itself; a MicroStore isn't
  // (there's no role or flag for it — see lib/api/endpoints.js's myMicrostoreApi
  // comment), so the only way to know is to ask the backend directly.
  const applicationResume = useRef(null);
  const routeAfterAuth = async (signedIn) => {
    if (hasAnyAdminAccess(signedIn)) {
      const dest = firstPermittedAdminPath(signedIn);
      if (dest && dest.startsWith('/admin')) { window.location.assign(dest); return; }
      go('admin');
      return;
    }
    try {
      const returnTo = sessionStorage.getItem('limitra.auth.returnTo');
      if (returnTo === 'checkout') {
        sessionStorage.removeItem('limitra.auth.returnTo');
        go('checkout');
        return;
      }
      const program = applicationResume.current ?? sessionStorage.getItem('limitra.store.application.resume');
      if (program === 'microstore' || program === 'celebrity') {
        applicationResume.current = program;
        sessionStorage.removeItem('limitra.store.application.resume');
        go(program === 'celebrity' ? 'becomeCelebrity' : 'startMicrostore');
        return;
      }
    } catch {}
    if (hasAffiliateAccess(signedIn)) { go('affiliateDashboard'); return; }
    try {
      const res = await myMicrostoreApi.get();
      if (res?.microstore || res) { go('microstoreDashboard'); return; }
    } catch (e) {}
    try {
      const res = await myCelebrityStoreApi.get();
      if (res?.celebrity_store || res) { go('celebrityStoreDashboard'); return; }
    } catch (e) {}
    go('account');
  };

  // Already signed in (e.g. a stale bookmark or the back button landed here
  // with a valid session already in place) — there's nothing to do on any
  // auth screen in that case, send them on to where signing in normally
  // goes. Waits for authLoading to resolve first so a real signed-out visitor
  // doesn't get stuck on a blank screen during the brief session check.
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    routeAfterAuth(user);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, isAuthenticated, user, go]);

  useEffect(() => {setM(mode);setErrs({});setFormError('');setIdm('email');}, [mode]);
  useEffect(() => {if (m === 'signup' || m === 'forgot') setIdm('email');}, [m]);
  useEffect(() => {
    if (m !== 'otp') return;
    setResend(otpFrom === 'login' ? 60 : 28);
    const id = setInterval(() => setResend((r) => r > 0 ? r - 1 : 0), 1000);
    return () => clearInterval(id);
  }, [m, otpFrom]);

  const isSocial = idm !== 'email';
  const meta = ID_METHODS[idm];
  const switchMethod = (k) => {setIdm((cur) => cur === k ? 'email' : k);setF((s) => ({ ...s, id: '', pass: '', confirm: '' }));setErrs({});setFormError('');};

  // Maps ApiError field errors onto our local field names; falls back to the
  // top-level message when the API returns a 422 with no usable field errors
  // (e.g. verify-email's "Invalid or expired code" comes back as errors: null).
  const applyErrors = (err, fieldMap) => {
    const fe = err instanceof ApiError && err.status === 422 ? fieldErrorsFrom(err) : {};
    const mapped = Object.fromEntries(Object.entries(fieldMap).map(([local, apiField]) => [local, fe[apiField]]));
    if (Object.values(mapped).some(Boolean)) setErrs(mapped);
    else setFormError(messageFrom(err));
  };

  const otpDest = idm === 'email' ? pendingEmail || f.id || 'your email' :
  idm === 'WhatsApp' ? f.id || 'your WhatsApp' :
  '@' + (f.id.replace(/^@/, '') || 'your handle') + ' on ' + idm;

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (m === 'signup' && !f.name.trim()) er.name = 'Enter your name';
    if (m !== 'otp' && m !== 'reset') {
      const v = f.id.trim();
      if (idm === 'email') {if (!/^\S+@\S+\.\S+$/.test(v)) er.id = 'Enter a valid email';} else
      if (idm === 'WhatsApp') {if (v.replace(/\D/g, '').length < 10) er.id = 'Enter a valid WhatsApp number';} else
      {if (v.replace(/^@/, '').length < 2) er.id = `Enter your ${idm} ${idm === 'Facebook' ? 'username' : 'handle'}`;}
    }
    // password only applies to the email method
    if (!isSocial && (m === 'signin' || m === 'signup') && f.pass.length < 6) er.pass = 'At least 6 characters';
    if (!isSocial && m === 'signup' && f.confirm !== f.pass) er.confirm = 'Passwords don’t match';
    if (m === 'otp' && otp.length < 6) er.otp = 'Enter the 6-digit code';
    // reset is its own screen now (see m === 'otp' && otpFrom === 'forgot' below,
    // which just moves on to here rather than submitting anything itself)
    if (m === 'reset') {
      if (f.pass.length < 6) er.pass = 'At least 6 characters';
      if (f.confirm !== f.pass) er.confirm = 'Passwords don’t match';
    }
    setErrs(er);
    setFormError('');
    if (Object.keys(er).length) return;

    setLoading(true);

    if (m === 'signin' && !isSocial) {
      try {
        await authApi.login({ email: f.id.trim(), password: f.pass });
        const signedIn = await refreshUser();
        toast('Welcome back!');
        await routeAfterAuth(signedIn);
      } catch (err) {
        if (err instanceof ApiError && err.status === 403 && err.message === 'Email address not verified. Please check your inbox.') {
          const email = f.id.trim();
          setPendingEmail(email);
          setF((fields) => ({ ...fields, pass: '' }));
          setOtp('');
          setOtpFrom('unverified');
          setM('otp');

          try {
            await authApi.resendVerification({ email });
            toast('Verification code resent');
          } catch (resendError) {
            setFormError(messageFrom(resendError));
          }
        } else {
          applyErrors(err, { id: 'email', pass: 'password' });
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    if (m === 'signup' && !isSocial) {
      try {
        await authApi.signup({
          name: f.name.trim(),
          email: f.id.trim(),
          password: f.pass,
          password_confirmation: f.confirm,
        });
        setLoading(false);
        setPendingEmail(f.id.trim());
        setOtp('');
        setOtpFrom('signup');
        setM('otp');
      } catch (err) {
        setLoading(false);
        applyErrors(err, { name: 'name', id: 'email', pass: 'password', confirm: 'password_confirmation' });
      }
      return;
    }

    if (m === 'forgot') {
      try {
        await authApi.forgotPassword({ email: f.id.trim() });
        setLoading(false);
        setPendingEmail(f.id.trim());
        setOtp('');
        setOtpFrom('forgot');
        toast('Code sent to your email');
        setM('otp');
      } catch (err) {
        setLoading(false);
        setFormError(messageFrom(err));
      }
      return;
    }

    if (m === 'otp' && otpFrom === 'forgot') {
      // Nothing to call yet — the backend only verifies the code together
      // with the new password (authApi.resetPassword takes otp+password in
      // one request), so this step just moves on to the password screen and
      // holds onto the code until that final submit.
      setLoading(false);
      setM('reset');
      return;
    }

    if (m === 'otp' && (otpFrom === 'signup' || otpFrom === 'unverified')) {
      try {
        await authApi.verifyEmail({ email: pendingEmail, otp });
        const verified = await refreshUser();
        setLoading(false);
        toast('Verified!');
        if (otpFrom === 'unverified') {
          await routeAfterAuth(verified);
          return;
        }
        try { window.dispatchEvent(new Event('lim:signup')); } catch (e) {}
        go(verified?.role === 'admin' ? 'admin' : 'account');
      } catch (err) {
        setLoading(false);
        applyErrors(err, { otp: 'otp' });
      }
      return;
    }

    if (m === 'otp' && otpFrom === 'login') {
      try {
        await authApi.otpVerify({ email: pendingEmail, code: otp });
        const loggedIn = await refreshUser();
        toast('Welcome back!');
        await routeAfterAuth(loggedIn);
      } catch (err) {
        applyErrors(err, { otp: 'code' });
      } finally {
        setLoading(false);
      }
      return;
    }

    if (m === 'reset') {
      try {
        // password_confirmation isn't in the documented request schema, but
        // the live backend's `confirmed` validation rule requires it anyway
        // (confirmed live: omitting it fails with "password field
        // confirmation does not match" even when the two fields match).
        await authApi.resetPassword({ email: pendingEmail, otp, password: f.pass, password_confirmation: f.confirm });
        setLoading(false);
        toast('Password reset — sign in with your new password');
        setF((s) => ({ ...s, pass: '', confirm: '' }));
        setM('signin');
      } catch (err) {
        setLoading(false);
        const fe = err instanceof ApiError && err.status === 422 ? fieldErrorsFrom(err) : {};
        if (fe.otp) {
          // the code itself was rejected (wrong/expired) — that's only
          // fixable back on the code screen, not here
          setM('otp');
          setErrs({ otp: fe.otp });
          setFormError('');
        } else {
          applyErrors(err, { pass: 'password' });
        }
      }
      return;
    }

    if (isSocial) {
      try {
        const provider = idm.toLowerCase();
        const res = await authApi.socialRedirect(provider);
        const url = res?.authorization_url || res?.url || res?.redirect_url;
        if (url) {
          window.location.href = url;
          return;
        }
        toast('Social sign-in URL was not returned by the server.', 'error');
      } catch (err) {
        toast(messageFrom(err, 'Social sign-in is unavailable right now.'), 'error');
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(false);
    toast('Unsupported authentication state.', 'error');
  };

  const startOtpLogin = async () => {
    const email = f.id.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setErrs({ id: 'Enter your email address first' });
      return;
    }
    setErrs({});
    setFormError('');
    setLoading(true);
    try {
      await authApi.otpRequest({ email });
      setPendingEmail(email);
      setOtpFrom('login');
      setOtp('');
      setM('otp');
      setResend(60);
      toast('One-time login code sent');
    } catch (err) {
      const msg = messageFrom(err);
      setFormError(msg);
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const resendCode = async () => {
    setResend(otpFrom === 'login' ? 60 : 28);
    if (otpFrom === 'forgot') {
      try { await authApi.forgotPassword({ email: pendingEmail }); toast('Code resent'); }
      catch (err) { toast(messageFrom(err), 'error'); }
    } else if (otpFrom === 'login') {
      try { await authApi.otpRequest({ email: pendingEmail }); toast('Code resent'); }
      catch (err) { toast(messageFrom(err), 'error'); }
    } else {
      try { await authApi.resendVerification({ email: pendingEmail }); toast('Verification code resent'); }
      catch (err) { toast(messageFrom(err), 'error'); }
    }
  };

  const titles = {
    signin: ['Welcome back', 'Sign in to continue to your Limitra account.'],
    signup: ['Create your account', 'Join Limitra for verified tech and exclusive deals.'],
    forgot: ['Reset password', 'Enter your email and we’ll send you a 6-digit code.'],
    otp: ['Verify it’s you', `We sent a 6-digit code to ${otpDest}.`],
    reset: ['Set a new password', 'Choose a new password for your account.']
  };

  const submitLabel = isSocial ?
  <>Continue with {idm} <Icon name="arrowr" size={17} /></> :
  m === 'signin' ? 'Sign in' : m === 'signup' ? 'Create account' : 'Send code';

  if (!authLoading && isAuthenticated) return null; // redirecting away, see effect above

  return (
    <div className="auth-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) go('home'); }}>
    <div className="auth-screen">
      <button className="auth-modal-x" onClick={() => go('home')} aria-label="Close"><Icon name="close" size={20} /></button>
      <div className="auth-aside">
        <div className="auth-aside-photo" style={authImg ? { backgroundImage: `url('${authImg}')` } : undefined} />
      </div>

      <div className="auth-panel">
        <div className="auth-form-wrap">
          <button className="auth-back mobile" onClick={() => go('home')}><Icon name="chevleft" size={16} /> Back</button>
          <div className="auth-brand-right"><Logo height={34} /></div>

          <h1>{m === 'otp' && otpFrom === 'unverified' ? 'Verify your email' : titles[m][0]}</h1>
          <p className="muted auth-sub">{m === 'otp' && otpFrom === 'unverified'
            ? `Enter the 6-digit verification code for ${pendingEmail}.`
            : titles[m][1]}</p>

          {m === 'signin' &&
          <>
              <div className="auth-social-switch">
                <span className="ass-label">Sign in with</span>
                <div className="auth-methods">
                  <button type="button" title="Use Email" aria-pressed={idm === 'email'}
                className={'auth-method email' + (idm === 'email' ? ' on' : '')}
                onClick={() => switchMethod('email')}>
                    <Icon name="mail" size={18} />
                  </button>
                  {SOCIAL_KEYS.map((k) =>
                <button key={k} type="button" title={`Use ${k}`} aria-pressed={idm === k}
                className={'auth-method ' + k.toLowerCase() + (idm === k ? ' on' : '')}
                onClick={() => switchMethod(k)}>
                      <SocialMark name={k} size={18} />
                    </button>
                )}
                </div>
              </div>
              <div className="auth-divider"><span>{isSocial ? `or use ${idm}` : 'or continue with email'}</span></div>
            </>
          }

          {m === 'signup' &&
          <p className="auth-social-note" style={{ marginBottom: 18 }}>
              <Icon name="info" size={14} />
              <span>Sign up with your email, we’ll send a verification code on the next screen.</span>
            </p>
          }

          {m === 'otp' ?
          <form onSubmit={submit}>
              <FormAlert>{formError}</FormAlert>
              <OtpInput onChange={setOtp} />
              {errs.otp && <span className="err-msg">{errs.otp}</span>}
              <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={loading} style={{ marginTop: 22 }}>
                {loading ? <span className="auth-spin" /> : (otpFrom === 'forgot' ? 'Continue' : 'Verify & continue')}
              </button>
              <p className="muted" style={{ textAlign: 'center', marginTop: 16, fontSize: 13.5 }}>
                Didn’t get the code? {resend > 0 ? <span>Resend in {resend}s</span> : <a className="link-btn" onClick={resendCode}>Resend code</a>}
              </p>
            </form> :

          m === 'reset' ?
          <form onSubmit={submit}>
              <FormAlert>{formError}</FormAlert>
              <div style={{ display: 'grid', gap: 14 }}>
                <AuthField label="New password" type={show ? 'text' : 'password'} icon="lock" value={f.pass} onChange={(v) => setF((s) => ({ ...s, pass: v }))} err={errs.pass} placeholder="••••••••" right={show ? 'Hide' : 'Show'} onRight={() => setShow((s) => !s)} />
                <AuthField label="Confirm new password" type={show ? 'text' : 'password'} icon="lock" value={f.confirm} onChange={(v) => setF((s) => ({ ...s, confirm: v }))} err={errs.confirm} placeholder="••••••••" />
              </div>
              <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={loading} style={{ marginTop: 22 }}>
                {loading ? <span className="auth-spin" /> : 'Reset password'}
              </button>
            </form> :

          <form onSubmit={submit} className="auth-form">
              <FormAlert>{formError}</FormAlert>
              {m === 'signup' && <AuthField label="Full name" icon="user" value={f.name} onChange={(v) => setF((s) => ({ ...s, name: v }))} err={errs.name} placeholder="Full name" />}

              <AuthField
              label={meta.label}
              type={meta.type || 'text'}
              icon={meta.icon}
              leading={meta.glyph ? <span className={'ai-soc ' + idm.toLowerCase()}><SocialMark name={idm} size={15} /></span> : null}
              prefix={meta.prefix}
              value={f.id}
              onChange={(v) => setF((s) => ({ ...s, id: v }))}
              err={errs.id}
              placeholder={meta.ph} />

              {isSocial &&
            <p className="auth-social-note">
                  <Icon name="info" size={14} />
                  <span>We’ll send a one-time code to your {idm} to confirm it’s you, no password needed.</span>
                </p>
            }

              {!isSocial && (m === 'signin' || m === 'signup') &&
            <AuthField label="Password" type={show ? 'text' : 'password'} icon="lock" value={f.pass} onChange={(v) => setF((s) => ({ ...s, pass: v }))} err={errs.pass} placeholder="••••••••" right={show ? 'Hide' : 'Show'} onRight={() => setShow((s) => !s)} />
            }
              {!isSocial && m === 'signup' && <AuthField label="Confirm password" type={show ? 'text' : 'password'} icon="lock" value={f.confirm} onChange={(v) => setF((s) => ({ ...s, confirm: v }))} err={errs.confirm} placeholder="••••••••" />}

              {!isSocial && m === 'signin' &&
            <div className="row between" style={{ margin: '2px 0 4px' }}>
                  <a className="link-btn" style={{ fontSize: 13 }} onClick={startOtpLogin}>Sign in with email code</a>
                  <a className="link-btn" onClick={() => setM('forgot')}>Forgot password?</a>
                </div>
            }

              <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={loading} style={{ marginTop: 8 }}>
                {loading ? <span className="auth-spin" /> : submitLabel}
              </button>
            </form>
          }

          <p className="auth-switch">
            {m === 'signin' && <>New to Limitra? <a className="link-btn" onClick={() => setM('signup')}>Create an account</a></>}
            {m === 'signup' && <>Already have an account? <a className="link-btn" onClick={() => setM('signin')}>Sign in</a></>}
            {(m === 'forgot' || m === 'otp') && <><a className="link-btn" onClick={() => { setM('signin'); setErrs({}); setFormError(''); }}>← Back to sign in</a></>}
            {m === 'reset' && <><a className="link-btn" onClick={() => { setM('otp'); setErrs({}); setFormError(''); }}>← Re-enter code</a></>}
          </p>

          {m === 'signup' && <p className="auth-terms">By creating an account you agree to Limitra’s <Link href="/pages/terms-of-service">Terms</Link> and <Link href="/pages/privacy-policy">Privacy Policy</Link>.</p>}
        </div>
      </div>
    </div>
    </div>);

}
