'use client';
/* LIMITRA, Careers — ported from legacy/pages-careers.jsx */
import '@/styles/careers.css';
import { usePageCopy } from '@/lib/usePageCopy';
import { useState, useMemo, useEffect, useRef } from 'react';
import { Icon } from '@/components/icons/Icon';
import { useStore } from '@/components/store/StoreProvider';
import { careersApi } from '@/lib/api/endpoints';
import { EmptyState } from '@/components/ui/Shared';
import { FField, Modal, Dropdown } from '@/components/forms/Shared';

const JOBS = [
  { id:'eng-fe',  title:'Senior Frontend Engineer',        dept:'Engineering',            loc:'Lagos (Hybrid)',  type:'Full-time', level:'Senior',     posted:'2d ago',
    blurb:'Build fast, accessible storefront experiences in React used by millions of shoppers across Nigeria.' },
  { id:'eng-be',  title:'Backend Engineer (Node.js)',      dept:'Engineering',            loc:'Remote',          type:'Full-time', level:'Mid–Senior', posted:'4d ago',
    blurb:'Design resilient services powering checkout, payments and order fulfilment at scale.' },
  { id:'eng-mob', title:'Mobile Engineer (React Native)',  dept:'Engineering',            loc:'Lagos (Hybrid)',  type:'Full-time', level:'Mid',        posted:'1w ago',
    blurb:'Own and grow the Limitra shopping app across Android and iOS.' },
  { id:'des-pd',  title:'Product Designer',                dept:'Product & Design',       loc:'Lagos (Hybrid)',  type:'Full-time', level:'Mid–Senior', posted:'3d ago',
    blurb:'Shape end-to-end shopping journeys, from discovery to delivery tracking.' },
  { id:'des-pm',  title:'Senior Product Manager',          dept:'Product & Design',       loc:'Lagos',           type:'Full-time', level:'Senior',     posted:'5d ago',
    blurb:'Lead the roadmap for buyer experience and conversion across the marketplace.' },
  { id:'mkt-gm',  title:'Growth Marketing Manager',        dept:'Marketing',              loc:'Lagos',           type:'Full-time', level:'Mid–Senior', posted:'1d ago',
    blurb:'Drive acquisition and retention across paid, organic and lifecycle channels.' },
  { id:'mkt-soc', title:'Social Media & Content Lead',     dept:'Marketing',              loc:'Remote',          type:'Part-time', level:'Mid',        posted:'6d ago',
    blurb:'Own Limitra’s voice across social, turning drops and deals into culture moments.' },
  { id:'mkt-aff', title:'Affiliate Programme Manager',     dept:'Marketing',              loc:'Lagos',           type:'Full-time', level:'Mid',        posted:'1w ago',
    blurb:'Grow and support our community of affiliates earning on every delivered sale.' },
  { id:'ops-wh',  title:'Warehouse Operations Lead',       dept:'Operations & Logistics', loc:'Ikeja, Lagos',    type:'Full-time', level:'Senior',     posted:'3d ago',
    blurb:'Run a fast, accurate fulfilment centre and keep next-day delivery promises.' },
  { id:'ops-lm',  title:'Last-Mile Delivery Coordinator',  dept:'Operations & Logistics', loc:'Abuja',           type:'Full-time', level:'Mid',        posted:'2w ago',
    blurb:'Coordinate riders and routes to deliver orders quickly and reliably.' },
  { id:'cx-assoc',title:'Customer Experience Associate',   dept:'Customer Experience',    loc:'Lagos',           type:'Full-time', level:'Entry',      posted:'2d ago',
    blurb:'Be the friendly, fast first response for shoppers across chat, email and phone.' },
  { id:'cx-night',title:'Customer Experience Associate (Night)', dept:'Customer Experience', loc:'Remote',      type:'Contract',  level:'Entry',      posted:'5d ago',
    blurb:'Support customers around the clock with empathy and quick problem-solving.' },
  { id:'fin-an',  title:'Finance Analyst',                 dept:'Finance',                loc:'Lagos',           type:'Full-time', level:'Mid',        posted:'1w ago',
    blurb:'Turn marketplace data into the reporting and insight that guides decisions.' },
  { id:'sp-sell', title:'Seller Partnerships Manager',     dept:'Sales & Partnerships',   loc:'Lagos',           type:'Full-time', level:'Mid–Senior', posted:'4d ago',
    blurb:'Recruit and grow verified sellers across phones, beauty, hair and fashion.' },
  { id:'sp-buy',  title:'Category Buyer, Beauty & Hair',  dept:'Sales & Partnerships',   loc:'Lagos',           type:'Full-time', level:'Mid',        posted:'1w ago',
    blurb:'Curate the brands and products that define our beauty and hair categories.' },
];

const DEPTS = ['All departments', ...Array.from(new Set(JOBS.map(j => j.dept)))];
const DEPT_ICON = {
  'Engineering':'grid', 'Product & Design':'spark', 'Marketing':'tag',
  'Operations & Logistics':'truck', 'Customer Experience':'headset', 'Finance':'dollar', 'Sales & Partnerships':'store',
};

function ApplyJobForm({ job, onDone }) {
  const { toast } = useStore();
  const [f, setF] = useState({ name:'', email:'', phone:'', link:'', note:'' });
  const [cvFile, setCvFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errs, setErrs] = useState({});
  const fileRef = useRef(null);
  const submit = async e => {
    e.preventDefault();
    const er = {};
    if (!f.name.trim()) er.name = 'Enter your full name';
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = 'Enter a valid email';
    if (f.phone.replace(/\D/g, '').length < 10) er.phone = 'Enter a valid phone number';
    setErrs(er);
    if (Object.keys(er).length) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('name', f.name.trim());
      fd.append('email', f.email.trim());
      fd.append('phone', f.phone.trim());
      if (f.link.trim()) fd.append('portfolio_url', f.link.trim());
      if (f.note.trim()) fd.append('cover_letter', f.note.trim());
      if (cvFile) fd.append('resume', cvFile);
      if (job.id === 'open') await careersApi.applyOpen(fd);
      else await careersApi.apply(job.id, fd);
      toast('Application submitted, we’ll be in touch!');
      onDone();
    } catch (err) {
      toast(err?.message || 'Could not submit application', 'error');
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <FField label="Full name" value={f.name} onChange={v => setF(s => ({ ...s, name: v }))} err={errs.name} placeholder="Lucy Limitra" />
        <FField label="Email" value={f.email} onChange={v => setF(s => ({ ...s, email: v }))} err={errs.email} placeholder="you@email.com" />
        <FField label="Phone" value={f.phone} onChange={v => setF(s => ({ ...s, phone: v }))} err={errs.phone} placeholder="+234 800 000 0000" />
        <FField label="Portfolio / LinkedIn" value={f.link} onChange={v => setF(s => ({ ...s, link: v }))} placeholder="linkedin.com/in/you" />
        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label>Why Limitra? <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
          <textarea className="input" rows={3} style={{ resize: 'vertical', fontFamily: 'inherit' }} value={f.note} placeholder="Tell us a little about you…" onChange={e => setF(s => ({ ...s, note: e.target.value }))} />
        </div>
        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label>Résumé / CV</label>
          <div className="cv-drop" onClick={() => fileRef.current?.click()} style={{ cursor: 'pointer' }}>
            <input ref={fileRef} type="file" accept=".pdf,.doc,.docx" hidden onChange={(e) => setCvFile(e.target.files?.[0] || null)} />
            <Icon name="download" size={18} /> {cvFile ? <b>{cvFile.name}</b> : <>Drag &amp; drop your CV, or <span className="link-btn" style={{ display: 'inline' }}>browse</span></>}
            <small className="muted" style={{ display: 'block', marginTop: 4 }}>PDF or DOCX, max 5MB</small>
          </div>
        </div>
      </div>
      <div className="modal-foot">
        <button type="button" className="btn btn-ghost" onClick={onDone} disabled={saving}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Submitting…' : 'Submit application'}</button>
      </div>
    </form>
  );
}

export function CareersPage() {
  const copy = usePageCopy('careers');
  const [jobsList, setJobsList] = useState(JOBS);
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('All departments');
  const [type, setType] = useState('All types');
  const [applyJob, setApplyJob] = useState(null);

  useEffect(() => {
    let cancelled = false;
    careersApi.jobs({ per_page: 50 })
      .then((res) => {
        if (cancelled) return;
        const items = res?.items ?? res?.data?.items ?? res?.data ?? [];
        if (Array.isArray(items) && items.length > 0) {
          setJobsList(items.map((j) => ({
            id: j.id,
            title: j.title,
            dept: j.department || j.dept || 'General',
            loc: j.location || j.loc || 'Lagos',
            type: j.employment_type || j.type || 'Full-time',
            level: j.level || 'Mid–Senior',
            posted: j.created_at ? new Date(j.created_at).toLocaleDateString() : 'Open',
            blurb: j.summary || j.description || '',
          })));
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const types = ['All types', 'Full-time', 'Part-time', 'Contract', 'Remote', 'Hybrid'];
  const counts = useMemo(() => {
    const m = {}; jobsList.forEach(j => { m[j.dept] = (m[j.dept] || 0) + 1; }); return m;
  }, [jobsList]);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    return jobsList.filter(j =>
      (dept === 'All departments' || j.dept === dept) &&
      (type === 'All types'
        || (type === 'Remote' && /remote/i.test(j.loc))
        || (type === 'Hybrid' && /hybrid/i.test(j.loc))
        || j.type === type) &&
      (!term || (j.title + ' ' + j.dept + ' ' + j.loc + ' ' + j.blurb).toLowerCase().includes(term))
    );
  }, [q, dept, type, jobsList]);

  const benefits = [
    ['dollar', copy("benefits.competitive-pay-equity"), copy("benefits.market-leading-salary-performance-bonus-and-share")],
    ['shield', copy("benefits.health-wellness"), copy("benefits.comprehensive-private-health-insurance-for-you-and")],
    ['spark', copy("benefits.learning-growth"), copy("benefits.an-annual-learning-budget-mentorship-and-a")],
    ['refresh', copy("benefits.flexible-hybrid-work"), copy("benefits.hybrid-schedules-and-fully-remote-roles-with")],
    ['tag', copy("benefits.staff-discount"), copy("benefits.generous-discounts-across-phones-beauty-hair-fashion")],
    ['gift', copy("benefits.time-off-parental-leave"), copy("benefits.generous-paid-time-off-public-holidays-and")],
  ];

  return (
    <div className="page page-fade">
      <section className="help-hero careers-hero">
        <div className="wrap" style={{ textAlign: 'center' }}>
          <span className="badge badge-soft" style={{ marginBottom: 16 }}><Icon name="spark" size={14} />{" " + copy("careers-at-limitra")}</span>
          <h1 style={{ fontSize: 40, marginBottom: 10 }}>{copy("build-the-future-of-shopping-in-africa")}</h1>
          <p className="muted" style={{ fontSize: 16, maxWidth: 600, marginInline: 'auto' }}>{copy("join-a-team-making-quality-products-accessible")}</p>
        </div>
      </section>

      <div className="wrap">
        {/* our benefits */}
        <section className="benefits-sec">
          <div className="aff-sec-head">
            <span className="eyebrow">{copy("our-benefits")}</span>
            <h2>{copy("why-you-ll-love-working-here")}</h2>
            <p className="muted" style={{ marginTop: 10, textWrap: 'pretty' }}>{copy("we-invest-in-our-team-the-way")}</p>
          </div>
          <div className="benefits-grid">
            {benefits.map(([ic, t, s]) => (
              <div key={t} className="benefit-card">
                <span className="benefit-ic"><Icon name={ic} size={22} /></span>
                <b>{t}</b>
                <p className="muted">{s}</p>
              </div>
            ))}
          </div>
        </section>

        {/* open roles heading + search + filters */}
        <div className="careers-roles-head">
          <span className="eyebrow">{copy("open-roles")}</span>
          <h2>{copy("find-your-next-role")}</h2>
        </div>
        <div className="careers-toolbar">
          <div className="careers-searchbar">
            <Icon name="search" size={19} className="muted" />
            <input placeholder={copy("placeholder.search-roles-by-title-location-or-keyword")} value={q} onChange={e => setQ(e.target.value)} />
            {q && <button className="sm-clear" onClick={() => setQ('')} aria-label="Clear"><Icon name="close" size={16} /></button>}
          </div>
          <div className="careers-selects">
            <div className="sel-field">
              <label>{copy("department")}</label>
              <Dropdown
                value={dept}
                onChange={setDept}
                width={232}
                getIcon={v => v === 'All departments' ? 'grid' : (DEPT_ICON[v] || 'grid')}
                getMeta={v => v === 'All departments' ? JOBS.length : counts[v]}
                options={DEPTS} />
            </div>
            <div className="sel-field">
              <label>{copy("type")}</label>
              <Dropdown
                value={type}
                onChange={setType}
                width={170}
                getIcon={v => ({ 'All types':'list', 'Full-time':'clock', 'Part-time':'clock', 'Contract':'edit', 'Remote':'location', 'Hybrid':'refresh' }[v] || 'clock')}
                options={types} />
            </div>
          </div>
        </div>

        {/* results */}
        <div className="careers-count">{results.length} {results.length === 1 ? 'open role' : 'open roles'}{dept !== 'All departments' ? ' in ' + dept : ''}</div>

        {results.length === 0 ? (
          <EmptyState icon="search" title={copy("title.no-roles-match-your-search")} body={copy("body.try-a-different-keyword-or-clear-the")} action="Clear filters" onAction={() => { setQ(''); setDept('All departments'); setType('All types'); }} />
        ) : (
          <div className="job-list">
            {results.map(j => (
              <div key={j.id} className="job-card">
                <div className="job-ic"><Icon name={DEPT_ICON[j.dept] || 'grid'} size={20} /></div>
                <div className="job-main">
                  <div className="job-top">
                    <h3>{j.title}</h3>
                    <span className="job-posted">{j.posted}</span>
                  </div>
                  <p className="muted job-blurb">{j.blurb}</p>
                  <div className="job-meta">
                    <span className="jm"><Icon name="grid" size={13} /> {j.dept}</span>
                    <span className="jm"><Icon name="location" size={13} /> {j.loc}</span>
                    <span className="jm"><Icon name="clock" size={13} /> {j.type}</span>
                    <span className="jm"><Icon name="user" size={13} /> {j.level}</span>
                  </div>
                </div>
                <div className="job-action">
                  <button className="btn btn-primary" onClick={() => setApplyJob(j)}>{copy("apply") + " "}<Icon name="arrowr" size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* no-fit CTA */}
        <div className="careers-cta">
          <div>
            <b>{copy("don-t-see-the-right-role")}</b>
            <span className="muted">{copy("we-re-always-meeting-great-people-send")}</span>
          </div>
          <button className="btn btn-outline" onClick={() => setApplyJob({ id: 'open', title: 'Open Application', dept: 'General', loc: 'Lagos / Remote', type: 'Full-time' })}>{copy("send-open-application")}</button>
        </div>
      </div>

      {applyJob && (
        <Modal title={'Apply, ' + applyJob.title} sub={applyJob.dept + ' · ' + applyJob.loc + ' · ' + applyJob.type} onClose={() => setApplyJob(null)}>
          <ApplyJobForm job={applyJob} onDone={() => setApplyJob(null)} />
        </Modal>
      )}
    </div>
  );
}
