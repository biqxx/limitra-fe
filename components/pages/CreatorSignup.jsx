'use client';
import '@/styles/affiliate.css';
/* LIMITRA, dedicated "create account" flows for the three Creator Programs
   (Affiliate, MicroStores, Celebrity Stores) — unlike the generic /auth/signup
   screen, these collect the program's own details in the same form and chain
   signup -> verify-email -> apply/create automatically, so joining a program
   never requires setting up a plain customer account first. */
import { usePageCopy } from '@/lib/usePageCopy';
import { useEffect, useState } from 'react';
import { Icon, Logo } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { OtpInput } from '@/components/pages/AuthPage';
import { FormAlert } from '@/components/forms/Shared';
import { StoreAudienceFields, emptyStoreApplication, storeAudiencePayload } from '@/components/forms/StoreAudienceFields';
import { isValidPhone, normalizePhone } from '@/components/store/StoreOwnerPhoneGate';
import { Breadcrumbs } from '@/components/ui/Shared';
import { authApi, affiliateApi, myMicrostoreApi, myCelebrityStoreApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/client';
import { fieldErrorsFrom, messageFrom } from '@/lib/api/errors';
import { getToken } from '@/lib/auth';
import { hasAffiliateAccess } from '@/lib/auth/permissions';

const CHANNELS = ['Instagram', 'TikTok', 'YouTube', 'X / Twitter', 'Blog / Website', 'WhatsApp / Telegram'];
const AUDIENCES = ['Under 10k', '10k-50k', '50k-250k', '250k+'];

// The "Channel / page link" field is filled in like "instagram.com/you",
// but the backend's website_url validator requires a full URL with a scheme
// — prepend one rather than reject what looks like a perfectly normal handle.
const toUrl = (v) => {
  const s = v.trim();
  if (!s) return undefined;
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
};



function Field({ def, value, onChange, err }) {
  return (
    <div className="field" style={{ gridColumn: def.full ? '1 / -1' : 'auto' }}>
      <label>{def.label}</label>
      {def.type === 'select' ? (
        <div className="sort-wrap" style={{ height: 49, borderRadius: 'var(--r-sm)', width: '100%' }}>
          <select className="sort-sel" style={{ width: '100%' }} value={value} onChange={(e) => onChange(e.target.value)}>
            {def.options.map((o) => <option key={o}>{o}</option>)}
          </select>
          <Icon name="chevdown" size={15} className="muted sort-chev" />
        </div>
      ) : def.type === 'textarea' ? (
        <textarea className="input" rows={3} style={{ resize: 'vertical', fontFamily: 'inherit' }} value={value} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className={'input' + (err ? ' err' : '')} type={def.type || 'text'} value={value} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      {err && <span className="err-msg">{err}</span>}
    </div>
  );
}

export function CreatorSignupPage({ program }) {
  const copy = usePageCopy('creator-signup');
  const PROGRAMS = {
    affiliate: {
      label: copy("programs.affiliate"),
      icon: 'share',
      eyebrow: copy("programs.join-the-affiliate-program"),
      title: copy("programs.become-a-limitra-affiliate"),
      desc: copy("programs.create-your-affiliate-account-in-one-step"),
      breadcrumb: copy("programs.become-an-affiliate"),
      details: [
        { key: 'channel', label: copy("programs.main-channel"), type: 'select', options: CHANNELS, default: CHANNELS[0] },
        { key: 'audience', label: copy("programs.audience-size"), type: 'select', options: AUDIENCES, default: AUDIENCES[1] },
        { key: 'handle', label: copy("programs.channel-page-link"), placeholder: copy("programs.instagram-com-yourhandle"), full: true },
        { key: 'about', label: copy("programs.tell-us-about-your-audience-optional"), type: 'textarea', optional: true, full: true, placeholder: copy("programs.who-follows-you-and-what-do-they") },
      ],
      submit: (f) => affiliateApi.apply({
        promotion_channels: [f.channel.toLowerCase().replace(/\s*\/.*$/, '').trim()],
        website_url: toUrl(f.handle),
        notes: f.about.trim() || undefined,
      }),
      successTitle: copy("programs.application-submitted"),
      successBody: copy("programs.your-account-is-ready-and-your-affiliate"),
    },
    microstore: {
      label: copy("programs.microstore"),
      icon: 'store',
      eyebrow: copy("programs.start-a-microstore"),
      title: copy("programs.create-your-microstore"),
      desc: copy("programs.set-up-your-account-and-your-storefront"),
      breadcrumb: copy("programs.start-a-microstore-2"),
      details: [
        { key: 'storeName', label: copy("programs.store-name"), placeholder: copy("programs.lucy-s-picks"), full: true },
        { key: 'tagline', label: copy("programs.tagline-optional"), optional: true, full: true, placeholder: copy("programs.curated-tech-lifestyle-finds") },
        { key: 'bio', label: copy("programs.about-your-store-optional"), type: 'textarea', optional: true, full: true, placeholder: copy("programs.what-makes-your-store-worth-following") },
      ],
      submit: (f) => myMicrostoreApi.create({
        name: f.storeName.trim(),
        phone: normalizePhone(f.phone),
        tagline: f.tagline.trim() || undefined,
        bio: f.bio.trim() || undefined,
        ...storeAudiencePayload(f),
      }),
      successTitle: 'Microstore application submitted',
      successBody: 'Your storefront will become public after an admin reviews and approves your application.',
    },
    celebrity: {
      label: copy("programs.celebrity-store"),
      icon: 'star',
      eyebrow: copy("programs.apply-for-a-celebrity-store"),
      title: copy("programs.become-a-celebrity-store-partner"),
      desc: copy("programs.create-your-account-and-set-up-your"),
      breadcrumb: copy("programs.celebrity-store-2"),
      details: [
        { key: 'storeName', label: copy("programs.store-name-2"), placeholder: copy("programs.jay-s-edit"), full: true },
        { key: 'tagline', label: copy("programs.tagline-optional-2"), optional: true, full: true, placeholder: copy("programs.curated-picks-from-my-closet") },
        { key: 'bio', label: copy("programs.about-your-store-optional-2"), type: 'textarea', optional: true, full: true, placeholder: copy("programs.what-makes-your-store-worth-following-2") },
      ],
      submit: (f) => myCelebrityStoreApi.create({
        name: f.storeName.trim(),
        phone: normalizePhone(f.phone),
        tagline: f.tagline.trim() || undefined,
        bio: f.bio.trim() || undefined,
        ...storeAudiencePayload(f),
      }),
      successTitle: 'Celebrity Store application submitted',
      successBody: 'Your storefront will become public after an admin reviews and approves your application.',
    },
  };

  const { go, toast, user, refreshUser, isAuthenticated, userResolved, hasMicrostore, hasCelebrityStore } = useStore();
  const isStoreApplication = program === 'microstore' || program === 'celebrity';
  const existingApplicant = isAuthenticated;
  const alreadyAffiliate = program === 'affiliate' && isAuthenticated && hasAffiliateAccess(user);
  const alreadyOwnsStore = program === 'celebrity' ? hasCelebrityStore : program === 'microstore' ? hasMicrostore : false;
  const draftKey = `limitra.${program}.application`;
  const cfg = PROGRAMS[program];
  const [step, setStep] = useState('form'); // form -> otp -> success
  const [f, setF] = useState(() => ({
    name: '', email: '', phone: '', password: '', confirm: '',
    ...emptyStoreApplication,
    ...Object.fromEntries(cfg.details.map((d) => [d.key, d.default || ''])),
  }));
  const [errs, setErrs] = useState({});
  const [formError, setFormError] = useState('');
  const [otp, setOtp] = useState('');
  const [otpKey, setOtpKey] = useState(0);
  const [otpErr, setOtpErr] = useState('');
  const [resendCooldown, setResendCooldown] = useState(30);
  const [resending, setResending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [affiliateStatus, setAffiliateStatus] = useState(null);

  useEffect(() => {
    if (program !== 'affiliate' || !isAuthenticated || alreadyAffiliate) return;
    let active = true;
    affiliateApi.applicationStatus()
      .then((res) => { if (active && res && (res.status || res.application)) setAffiliateStatus(res.application || res); })
      .catch(() => {});
    return () => { active = false; };
  }, [program, isAuthenticated, alreadyAffiliate]);

  useEffect(() => {
    if (step !== 'otp') return;
    setResendCooldown(30);
    const id = setInterval(() => setResendCooldown((r) => (r > 0 ? r - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [step]);

  useEffect(() => {
    if (!isStoreApplication) return;
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
      if (draft) setF((fields) => ({ ...fields, ...draft }));
    } catch {}
  }, [draftKey, isStoreApplication]);

  useEffect(() => {
    if (!isStoreApplication) return;
    const savedPhone = String(user?.phone || user?.profile?.phone || '').trim();
    if (!savedPhone) return;
    setF((fields) => (fields.phone ? fields : { ...fields, phone: savedPhone }));
  }, [isStoreApplication, user?.phone, user?.profile?.phone]);

  const saveApplication = () => {
    if (!isStoreApplication) return;
    try {
      const { phone, storeName, tagline, bio, socialHandles, estimatedFollowers } = f;
      sessionStorage.setItem(draftKey, JSON.stringify({ phone, storeName, tagline, bio, socialHandles, estimatedFollowers }));
    } catch {}
  };

  const submitApplication = async () => {
    await cfg.submit(f);
    if (isStoreApplication) {
      try { sessionStorage.removeItem(draftKey); sessionStorage.removeItem('limitra.store.application.resume'); } catch {}
    }
  };

  const set = (key, v) => setF((s) => ({ ...s, [key]: v }));

  const submitForm = async (e) => {
    e.preventDefault();
    if (!userResolved) return;
    const er = {};
    if (!existingApplicant && !f.name.trim()) er.name = 'Enter your full name';
    if (!existingApplicant && !/^\S+@\S+\.\S+$/.test(f.email.trim())) er.email = 'Enter a valid email';
    if (isStoreApplication && !isValidPhone(f.phone)) er.phone = 'Enter a valid phone number (e.g. +2348012345678)';
    if (!existingApplicant && f.password.length < 8) er.password = 'At least 8 characters';
    if (!existingApplicant && f.confirm !== f.password) er.confirm = 'Passwords don’t match';
    cfg.details.forEach((d) => { if (!d.optional && !String(f[d.key] || '').trim()) er[d.key] = 'Required'; });
    setErrs(er);
    setFormError('');
    if (Object.keys(er).length) return;

    setLoading(true);
    try {
      if (existingApplicant) {
        await submitApplication();
        await refreshUser();
        setStep('success');
        return;
      }
      saveApplication();
      await authApi.signup({
        name: f.name.trim(),
        email: f.email.trim(),
        ...(isStoreApplication ? { phone: normalizePhone(f.phone) } : {}),
        password: f.password,
        password_confirmation: f.confirm,
      });
      setOtp('');
      setOtpKey((k) => k + 1);
      setOtpErr('');
      setStep('otp');
    } catch (err) {
      const fe = err instanceof ApiError && err.status === 422 ? fieldErrorsFrom(err) : {};
      if (Object.keys(fe).some((key) => ['name', 'email', 'phone', 'password', 'password_confirmation'].includes(key))) {
        setErrs({ name: fe.name, email: fe.email, phone: fe.phone, password: fe.password, confirm: fe.password_confirmation });
      } else {
        setFormError(messageFrom(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const submitOtp = async (e) => {
    e.preventDefault();
    if (otp.length < 6) { setOtpErr('Enter the 6-digit code'); return; }
    setLoading(true);
    setOtpErr('');
    try {
      await authApi.verifyEmail({ email: f.email.trim(), otp });
      try { window.dispatchEvent(new Event('lim:signup')); } catch (e2) {}
      // verify-email is documented to return a session token, but if the live
      // backend doesn't actually issue one here, the next call (cfg.submit)
      // would silently 401 with no token attached — log in explicitly with
      // the password just set, rather than trust that assumption blindly.
      if (!getToken()) {
        await authApi.login({ email: f.email.trim(), password: f.password });
      }
      if (cfg.submit) {
        try {
          await submitApplication();
          setSubmitError('');
        } catch (err) {
          setSubmitError(messageFrom(err, `We couldn’t set up your ${cfg.label} account.`));
        }
      }
      await refreshUser();
      setStep('success');
    } catch (err) {
      const fe = err instanceof ApiError && err.status === 422 ? fieldErrorsFrom(err) : {};
      setOtpErr(fe.otp || messageFrom(err));
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (resending || resendCooldown > 0) return;
    setResending(true);
    setOtpErr('');
    try {
      await authApi.resendVerification({ email: f.email.trim() });
      setOtp('');
      setOtpKey((k) => k + 1);
      setResendCooldown(30);
      toast('Verification code resent');
    } catch (err) {
      const msg = messageFrom(err);
      setOtpErr(msg);
      toast(msg, 'error');
      if (err instanceof ApiError && err.status === 429) {
        setResendCooldown(30);
      }
    } finally {
      setResending(false);
    }
  };

  const retrySubmit = async () => {
    if (!cfg.submit) return;
    setLoading(true);
    try {
      await submitApplication();
      setSubmitError('');
      toast(`${cfg.label} account set up!`);
    } catch (err) {
      setSubmitError(messageFrom(err, `We couldn’t set up your ${cfg.label} account.`));
    } finally {
      setLoading(false);
    }
  };


  return (
    <div className="page page-fade">
      <div className="wrap"><Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: cfg.breadcrumb }]} /></div>

      <section className="sec" style={{ paddingTop: 10, maxWidth: 640, marginInline: 'auto' }}>
        <div className="wrap">
          {step !== 'success' && (
            <div className="aff-sec-head" style={{ textAlign: 'center', marginBottom: 20 }}>
              <span className="eyebrow">{cfg.eyebrow}</span>
              <h1 style={{ fontSize: 30 }}>{cfg.title}</h1>
              <p className="muted" style={{ marginTop: 10, textWrap: 'pretty' }}>{cfg.desc}</p>
            </div>
          )}

          {step === 'form' && !userResolved && (
            <div className="aff-form card" style={{ textAlign: 'center', padding: 32 }}>
              <p className="muted">Checking your account…</p>
            </div>
          )}
          {step === 'form' && userResolved && existingApplicant && (alreadyOwnsStore || alreadyAffiliate) && (
            <div className="aff-success card">
              <div className="success-check" style={{ width: 64, height: 64, marginBottom: 16 }}><Icon name="check" size={30} stroke={3} /></div>
              <h3 style={{ fontSize: 22 }}>You’re already enrolled</h3>
              <p className="muted" style={{ marginTop: 8 }}>Your current account already has access to this program.</p>
              <button
                className="btn btn-primary"
                style={{ marginTop: 14 }}
                onClick={() => go(program === 'affiliate' ? 'affiliateDashboard' : program === 'celebrity' ? 'celebrityStoreDashboard' : 'microstoreDashboard')}
              >
                Open your dashboard
              </button>
            </div>
          )}
          {step === 'form' && userResolved && existingApplicant && !alreadyAffiliate && program === 'affiliate' && affiliateStatus && (
            <div className="aff-success card">
              <div className="success-check" style={{ width: 64, height: 64, marginBottom: 16 }}><Icon name="clock" size={30} /></div>
              <h3 style={{ fontSize: 22 }}>Application {affiliateStatus.status || 'received'}</h3>
              <p className="muted" style={{ marginTop: 8 }}>
                {affiliateStatus.status === 'approved'
                  ? 'Your affiliate application has been approved.'
                  : affiliateStatus.status === 'rejected'
                    ? 'Your previous affiliate application was declined.'
                    : 'We already have an application on file for your account and our team is reviewing it.'}
              </p>
              {affiliateStatus.status === 'approved' && (
                <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => go('affiliateDashboard')}>Open your dashboard</button>
              )}
              {affiliateStatus.status === 'rejected' && (
                <button type="button" className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => setAffiliateStatus(null)}>Apply again</button>
              )}
            </div>
          )}
          {step === 'form' && userResolved && !(existingApplicant && (alreadyOwnsStore || alreadyAffiliate || (program === 'affiliate' && affiliateStatus))) && (
            <form className="aff-form card" onSubmit={submitForm}>
              <FormAlert>{formError}</FormAlert>
              {existingApplicant && (
                <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
                  Applying with your signed-in account{user?.email ? ` (${user.email})` : ''}.
                </p>
              )}
              <div className="form-grid">
                {!existingApplicant && <>
                <Field def={{ key: 'name', label: 'Full name', placeholder: 'Lucy Limitra' }} value={f.name} onChange={(v) => set('name', v)} err={errs.name} />
                <Field def={{ key: 'email', label: 'Email address', type: 'email', placeholder: 'you@email.com' }} value={f.email} onChange={(v) => set('email', v)} err={errs.email} />
                <Field def={{ key: 'password', label: 'Password', type: 'password', placeholder: '••••••••' }} value={f.password} onChange={(v) => set('password', v)} err={errs.password} />
                <Field def={{ key: 'confirm', label: 'Confirm password', type: 'password', placeholder: '••••••••' }} value={f.confirm} onChange={(v) => set('confirm', v)} err={errs.confirm} />
                </>}
                {isStoreApplication && (
                  <Field
                    def={{ key: 'phone', label: 'Phone number', type: 'tel', placeholder: 'e.g. +234 801 234 5678', full: true }}
                    value={f.phone}
                    onChange={(v) => set('phone', v)}
                    err={errs.phone}
                  />
                )}
                {cfg.details.map((d) => (
                  <Field key={d.key} def={d} value={f[d.key]} onChange={(v) => set(d.key, v)} err={errs[d.key]} />
                ))}
                {program !== 'affiliate' && <StoreAudienceFields form={f} onChange={set} />}
              </div>
              <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={loading || !userResolved} style={{ marginTop: 18 }}>
                {loading ? <span className="auth-spin" /> : existingApplicant ? 'Submit application' : <>{copy("create-my") + " "}{cfg.label}{" " + copy("account") + " "}<Icon name="arrowr" size={18} /></>}
              </button>
              {!existingApplicant && <p className="muted" style={{ fontSize: 12, textAlign: 'center', marginTop: 12 }}>{copy("already-have-a-limitra-account") + " "}<a className="link-btn" onClick={() => { saveApplication(); if (isStoreApplication) { try { sessionStorage.setItem('limitra.store.application.resume', program); } catch {} } go('auth', 'signin'); }}>{copy("sign-in")}</a>{" " + copy("instead")}</p>}
            </form>
          )}

          {step === 'otp' && (
            <form className="aff-form card" onSubmit={submitOtp} style={{ textAlign: 'center' }}>
              <h3 style={{ fontSize: 20, marginBottom: 6 }}>{copy("verify-it-s-you")}</h3>
              <p className="muted" style={{ marginBottom: 20 }}>{copy("we-sent-a-6-digit-code-to") + " "}{f.email}.</p>
              <div style={{ display: 'flex', justifyContent: 'center' }}><OtpInput key={otpKey} onChange={setOtp} /></div>
              {otpErr && <span className="err-msg">{otpErr}</span>}
              <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={loading} style={{ marginTop: 20 }}>
                {loading ? <span className="auth-spin" /> : 'Verify & continue'}
              </button>
              <p className="muted" style={{ marginTop: 14, fontSize: 13.5 }}>
                {copy("didn-t-get-the-code") + " "}
                {resendCooldown > 0
                  ? <span>Resend in {resendCooldown}s</span>
                  : <button type="button" className="link-btn" disabled={resending} onClick={resend}>{resending ? 'Sending…' : copy("resend-code")}</button>}
              </p>
            </form>
          )}

          {step === 'success' && submitError && (
            <div className="aff-success card">
              <div className="success-check" style={{ width: 72, height: 72, marginBottom: 20, background: 'var(--red-soft, #FDE8E8)' }}><Icon name="close" size={32} stroke={3} /></div>
              <h3 style={{ fontSize: 22 }}>{copy("your-account-was-created")}</h3>
              <p className="muted" style={{ marginTop: 8 }}>{copy("but-setting-up-your") + " "}{cfg.label}{" " + copy("account-failed") + " "}{submitError}</p>
              <button className="btn btn-primary" disabled={loading} style={{ marginTop: 14 }} onClick={retrySubmit}>{loading ? 'Retrying…' : 'Try again'}</button>
              <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>{copy("or") + " "}<a className="link-btn" onClick={() => go('account')}>{copy("go-to-your-account")}</a>{" " + copy("and-try-later")}</p>
            </div>
          )}

          {step === 'success' && !submitError && (
            <div className="aff-success card">
              <div className="success-check" style={{ width: 72, height: 72, marginBottom: 20 }}><Icon name="check" size={36} stroke={3} /></div>
              <h3 style={{ fontSize: 24 }}>{cfg.successTitle}</h3>
              <p className="muted" style={{ marginTop: 8 }}>{cfg.successBody}</p>
              {program === 'microstore' && (
                <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => go('microstoreDashboard')}>{copy("go-to-my-microstore-dashboard")}</button>
              )}
              {program === 'celebrity' && (
                <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => go('celebrityStoreDashboard')}>{copy("go-to-my-celebrity-store-dashboard")}</button>
              )}
              {program !== 'microstore' && program !== 'celebrity' && (
                <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => go('account')}>{copy("go-to-my-account")}</button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
