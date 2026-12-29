'use client';

// PLAN. Someone other than Shameel sees the week they made themselves
// (components/MyPlanEditor.js) with no planned runs.
//
// Shameel's 5-day week (Dec 2026): each weekday is a morning 3 km run and
// a gym session. Runs are logged here (time, distance, feel); Start publishes
// the day's session and opens Train. Replaces Coach in the nav; the one-off
// builder is still at /coach, linked at the bottom.

import { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMsal } from '@/lib/me';
import BottomNav from '@/components/BottomNav';
import DaySheet from '@/components/DaySheet';
import { todayISO, onDayChange } from '@/lib/day';
import { captureError } from '@/lib/monitoring';
import { eyebrow, chip } from '@/lib/ui';
import { pickPlan } from '@/lib/plan';
import { rolledWeek, planBase, isSwap, publishToday, publishMakeUp, makeUpId, isStaleWeekPublish } from '@/lib/weekPlan';
import { hasBuiltInPlan } from '@/lib/people';
import { loadLogs, cachedLogs, getWithRetry } from '@/lib/logStore';
import { sessionFromLogs } from '@/lib/myPlan';
import MyPlanEditor from '@/components/MyPlanEditor';
import {
  isRunLog, runFromLog, parseRunTime, fmtTime, fmtPace, saveRun, skipRun, clearRun, setGymSkipped,
  runStateOn, gymSkippedOn, trainingLogs, readLogs,
} from '@/lib/runs';

const API = 'https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api';
const PLANS_KEY = process.env.NEXT_PUBLIC_PLANS_API_KEY;

const card = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 26 };
const row = { display: 'flex', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, background: 'var(--soft)' };
const tickBox = (on) => ({
  width: 32, height: 32, borderRadius: 10, flexShrink: 0, boxSizing: 'border-box',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  background: on ? 'var(--accent)' : 'transparent', border: on ? 'none' : '2px solid var(--ink-3)', color: 'var(--on-accent)',
});
// A skipped item: a dashed box with a dash. Neutral on purpose, not a red X.
const skipBox = { ...tickBox(false), border: '2px dashed var(--ink-3)', color: 'var(--ink-3)' };
const Dash = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg>
);
const linkBtn = {
  minHeight: 44, minWidth: 44, padding: '0 6px', background: 'none', border: 'none', color: 'var(--ink-2)',
  fontSize: 13, fontWeight: 700, cursor: 'pointer', flexShrink: 0,
};
const Tick = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L19 7" /></svg>
);

// useSearchParams needs a Suspense wrapper in a static export.
export default function PlanPage() {
  return <Suspense fallback={null}><PlanScreen /></Suspense>;
}

function PlanScreen() {
  const router = useRouter();
  const { accounts } = useMsal();
  const userId = accounts[0]?.localAccountId;
  const [day, setDay] = useState(todayISO());
  const [logs, setLogs] = useState([]);
  const [activePlan, setActivePlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(''); // why the last fetch failed
  const [haveLogs, setHaveLogs] = useState(false); // real workouts, from the server or this phone's copy
  const lastLoad = useRef(0);
  // /plan?edit=1 (Make my plan on Home, end of setup) opens the editor straight away.
  const params = useSearchParams();
  const wantsEdit = params.has('edit');
  const wantsCheck = params.has('check');
  const [rawLogs, setRawLogs] = useState([]);
  const [editing, setEditing] = useState(wantsEdit);
  const [sheet, setSheet] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const [skipping, setSkipping] = useState(false);
  const [openDay, setOpenDay] = useState(null); // date of the day sheet, or null
  // Everything here depends on today's date on THIS phone. The page is built
  // ahead of time on a server with another date, so draw it only once mounted;
  // otherwise React sees two different pages and throws a hydration error.
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setMounted(true); setDay(todayISO()); }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    lastLoad.current = Date.now();
    const show = (sent) => {
      const l = readLogs(sent);
      setRawLogs(sent); setLogs(l); setHaveLogs(true);
      if (!hasBuiltInPlan(userId)) setActivePlan(sessionFromLogs(l));
    };
    // The copy on this phone first, so the week is right from the first second.
    const saved = cachedLogs(userId);
    if (saved) show(saved);
    // Fetched separately: a session that won't load must not hide the workouts.
    const [lr, pr] = await Promise.allSettled([
      loadLogs(userId),
      hasBuiltInPlan(userId) ? getWithRetry(`${API}/workoutPlans?userId=${userId}`, PLANS_KEY) : null,
    ]);
    if (lr.status === 'fulfilled') { show(lr.value); setLoadError(''); } else {
      setLoadError(lr.reason?.message || 'no connection');
      captureError(lr.reason, { screen: 'plan', action: 'load', endpoint: 'gymLogs' });
    }
    try {
      if (pr.status === 'rejected') throw pr.reason;
      if (pr.value?.ok) setActivePlan(pickPlan(await pr.value.json()));
      else if (pr.value && pr.value.status !== 404) throw new Error(`workoutPlans ${pr.value.status}`);
    } catch (e) { captureError(e, { screen: 'plan', action: 'load-plan', endpoint: 'workoutPlans' }); }
    setLoading(false);
  }, [userId]);

  // Fetch again when the app comes back to the front or the signal returns.
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible' && Date.now() - lastLoad.current > 15000) load(); };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('online', load);
    return () => { document.removeEventListener('visibilitychange', again); window.removeEventListener('online', load); };
  }, [load]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);
  useEffect(() => onDayChange(day, (next) => { setDay(next); load(); }), [day, load]);

  if (!mounted) {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--ink)', padding: '56px 20px 0' }}>
        <h1 className="gd-title">Plan.</h1>
        <BottomNav />
      </div>
    );
  }

  // Missed days move along: see rolledWeek in lib/weekPlan.js.
  const base = planBase(userId, logs, day);
  const week = rolledWeek(logs, day, base);
  const own = !!base.custom;
  const perWeek = own ? base.filter((d) => !d.rest).length : 5;
  const noPlan = own && !base.saved;
  const restToday = !!base.find((d) => d.date === day)?.rest;
  // `logs` holds everything saved, skips included; `train` is only real training.
  const train = trainingLogs(logs);
  const runs = train.map(runFromLog).filter(Boolean);
  const runOn = (date) => runs.find((r) => r.date === date) || null;
  const runSkipped = (date) => !!runStateOn(logs, date)?.skipped;
  const gymOn = (date) => train.some((l) => l.date === date && !isRunLog(l));
  const gymSkipped = (date) => !gymOn(date) && gymSkippedOn(logs, date);
  // Five sessions a week, wherever they land (a Saturday catch-up counts).
  const doneDays = Math.min(perWeek, week.sessionsDone);
  const weekKm = week.reduce((a, d) => a + (runOn(d.date)?.km || 0), 0);
  const today = week.find((d) => d.date === day) || week[0];
  const todayRun = runOn(day);
  const todayGym = gymOn(day);
  const todayRunSkipped = runSkipped(day);
  const todayGymSkipped = gymSkipped(day);
  const published = activePlan && activePlan.date === day && !isStaleWeekPublish(activePlan, day, today);
  const swappedTo = published && isSwap(activePlan) && !todayGym && !todayGymSkipped ? activePlan.name.replace(/ Day$/, '') : null;
  const best3k = runs.filter((r) => r.km >= 3 && r.secs).reduce((b, r) => {
    const t = r.secs * (3 / r.km); return b === null || t < b ? t : b;
  }, null);

  async function startGym(undoSwap = false) {
    setStartError('');
    if (published && !undoSwap) { router.push('/workout'); return; }
    setStarting(true);
    try {
      await publishToday(userId, today);
      router.push('/workout');
    } catch (e) {
      setStartError(e.message || 'Could not start today\u2019s session.');
      captureError(e, { screen: 'plan', action: 'publish-today' });
    } finally { setStarting(false); }
  }

  // Do a later session today. Its first logged set tells rolledWeek which one was
  // done, and today's session moves along.
  async function startInstead(session) {
    setStartError('');
    if (activePlan && activePlan.date === day && activePlan.name === `${session.name} Day`) { router.push('/workout'); return; }
    setStarting(true);
    try {
      await publishToday(userId, session, { swap: true });
      router.push('/workout');
    } catch (e) {
      setStartError('Couldn\u2019t start that session. Check your connection and try again.');
      captureError(e, { screen: 'plan', action: 'swap-today' });
    } finally { setStarting(false); }
  }

  async function startMakeUp(fromIso) {
    setStartError('');
    if (activePlan && activePlan.id === makeUpId(fromIso) && activePlan.date === day) { router.push('/workout'); return; }
    setStarting(true);
    try {
      await publishMakeUp(userId, fromIso, own ? base.find((d) => d.date === fromIso) : undefined);
      router.push('/workout');
    } catch (e) {
      setStartError(e.message || 'Could not start that session.');
      captureError(e, { screen: 'plan', action: 'publish-makeup' });
    } finally { setStarting(false); }
  }

  async function toggleGymSkip() {
    setStartError(''); setSkipping(true);
    try {
      await setGymSkipped({ userId, date: day, skipped: !todayGymSkipped });
      await load();
    } catch (e) {
      setStartError('Couldn\u2019t save that. Check your connection and try again.');
      captureError(e, { screen: 'plan', action: 'skip-gym' });
    } finally { setSkipping(false); }
  }

  // What the card shows: the session picked instead, if there is one.
  const shown = (swappedTo && week.find((d) => d.name === swappedTo && d.status === 'planned')) || today;
  // Without the workouts, any session shown would be a guess.
  const waiting = !haveLogs;
  const retry = () => { setLoading(true); load(); };
  const word = waiting ? (loading ? 'Loading.' : 'Not loaded.') : noPlan ? 'Your plan.' : today.rest ? 'Rest.' : `${shown.name}.`;

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--ink)', paddingBottom: 120 }}>
      <div style={{ padding: '56px 20px 0', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div>
          <p style={{ ...eyebrow, letterSpacing: '0.14em', marginBottom: 8 }}>This week &middot; {week[0].dayNum}&ndash;{week[own ? 6 : 4].dayNum}{week[0].rotation ? <> &middot; Week {week[0].rotation} of 3</> : null}</p>
          <h1 className="gd-title">Plan.</h1>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 10 }}>
            <span><b>{waiting ? '\u2013' : doneDays} of {perWeek}</b> <span style={{ color: 'var(--ink-2)' }}>days done</span></span>
            {(!own || weekKm > 0) && <span><b>{weekKm.toFixed(1)} km</b> <span style={{ color: 'var(--ink-2)' }}>run this week</span></span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, perWeek)}, minmax(0, 1fr))`, gap: 6 }}>
            {Array.from({ length: Math.max(1, perWeek) }, (_, i) => i).map((i) => (
              <div key={i} className={i < doneDays ? 'gd-pour' : undefined} style={{
                height: 6, borderRadius: 3, animationDelay: `${0.1 + i * 0.15}s`,
                background: i < doneDays ? 'var(--accent)' : i === doneDays && !today.rest && !todayGym ? 'var(--ember)' : 'var(--soft)',
              }} />
            ))}
          </div>
        </div>

        {loadError && !waiting && (
          <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)' }}>
            <span style={{ flex: 1 }}>Couldn&rsquo;t refresh ({loadError}). This is your week as last saved on this phone.</span>
            <button onClick={retry} disabled={loading} style={linkBtn}>{loading ? 'Trying…' : 'Try again'}</button>
          </div>
        )}

        {/* ── TODAY ── */}
        <div style={{ ...card, padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ ...eyebrow, letterSpacing: '0.14em' }}>Today &middot; {new Date().toLocaleDateString('en-NZ', { weekday: 'long' })}</p>
          <h2 key={word} className="gd-mega gd-thud" aria-label={word} style={{ fontSize: 'clamp(56px, 18vw, 72px)' }}>
            {/* Letters drop in one by one; each word stays whole so "Full Body" keeps its space. */}
            {word.split(' ').map((w, n, all) => {
              const before = all.slice(0, n).join(' ').length;
              return (
                <span key={n}>{n > 0 && ' '}<span style={{ display: 'inline-block', maxWidth: '100%' }}>
                  {w.split('').map((ch, i) => <span key={i} className="gd-ltr" style={{ animationDelay: `${0.15 + (before + i) * 0.06}s` }}>{ch}</span>)}
                </span></span>
              );
            })}
          </h2>

          {waiting && !loading ? (
            <>
              <p role="alert" style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: 'var(--ink-2)' }}>Couldn&rsquo;t load your workouts ({loadError || 'no connection'}). This is a loading problem, not a missed workout. Check your signal and try again.</p>
              <button onClick={retry} className="gd-slant" style={{ minHeight: 58, fontSize: 16, fontWeight: 700, border: 'none', background: 'var(--grad)', color: 'var(--on-accent)', letterSpacing: '0.04em', textTransform: 'uppercase', cursor: 'pointer' }}>Try again</button>
            </>
          ) : waiting ? (
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: 'var(--ink-2)' }}>Checking what you&rsquo;ve done so far. This can take a few seconds.</p>
          ) : noPlan ? (
            <>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: 'var(--ink-2)' }}>{loading ? 'Loading…' : 'You haven\u2019t made a plan yet. Pick your training days, then the exercises for each one.'}</p>
              {!loading && !loadError && (
                <button onClick={() => setEditing(true)} className="gd-slant" style={{ minHeight: 58, fontSize: 16, fontWeight: 700, border: 'none', background: 'var(--grad)', color: 'var(--on-accent)', letterSpacing: '0.04em', textTransform: 'uppercase', cursor: 'pointer' }}>Make my plan</button>
              )}
            </>
          ) : today.rest ? (
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: 'var(--ink-2)' }}>Rest day. A long walk if you feel like it. Recovery is part of the plan.</p>
          ) : (
            <>
              {today.movedFrom && !swappedTo && (
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ink-2)' }}>
                  {today.restsFrom && today.status === 'today'
                    ? `You did ${today.restsFrom.after} yesterday, so it\u2019s ${today.name} today. ${today.restsFrom.next} comes later, once those muscles have rested.`
                    : `${today.name} moved here from ${today.movedFrom}${today.day === 'Sat' || today.status !== 'today' ? '.' : ', so the rest of the week slides along a day.'}`}
                </p>
              )}
              {today.run && <button onClick={() => setSheet(true)} style={{ ...row, width: '100%', border: 'none', color: 'var(--ink)', textAlign: 'left', cursor: 'pointer', minHeight: 64 }}>
                {todayRunSkipped ? <span style={skipBox}><Dash /></span> : <span style={tickBox(!!todayRun)}>{todayRun && <Tick />}</span>}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>Morning run &middot; 3 km</span>
                  <span style={{ display: 'block', fontSize: 13, color: 'var(--ink-2)', marginTop: 2 }}>
                    {todayRun ? `${todayRun.km} km${todayRun.secs ? ` · ${fmtTime(todayRun.secs)} · ${fmtPace(todayRun.secs, todayRun.km)} /km` : ''}${todayRun.feel ? ` · ${todayRun.feel}` : ''}` : todayRunSkipped ? 'Skipped today. Tap to change' : `${today.run}. Tap to log`}
                  </span>
                </span>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{todayRun || todayRunSkipped ? 'Edit' : 'Log'}</span>
              </button>}
              <div style={row}>
                {todayGymSkipped ? <span style={skipBox}><Dash /></span> : <span style={tickBox(todayGym)}>{todayGym && <Tick />}</span>}
                <button onClick={() => setOpenDay(shown.date)} aria-label={`See today's ${shown.name} exercises`} style={{ flex: 1, minWidth: 0, minHeight: 44, background: 'none', border: 'none', padding: 0, color: 'var(--ink)', textAlign: 'left', cursor: 'pointer' }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>Gym &middot; {shown.name}</span>
                  <span style={{ display: 'block', fontSize: 13, color: 'var(--ink-2)', marginTop: 2 }}>
                    {todayGymSkipped ? 'Skipped today' : `${shown.exercises.length} exercises · tap to see them`}
                  </span>
                </button>
                {!todayGym && (
                  <button onClick={toggleGymSkip} disabled={skipping || !userId} style={{ ...linkBtn, opacity: skipping ? 0.6 : 1 }}>
                    {skipping ? '…' : todayGymSkipped ? 'Undo' : 'Skip'}
                  </button>
                )}
              </div>
              {todayGymSkipped && (
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ink-2)' }}>
                  Fine. One day off doesn&rsquo;t undo the work. Back at it tomorrow.
                </p>
              )}
              <button onClick={() => startGym()} disabled={starting || !userId} className="gd-slant" style={{
                minHeight: 58, fontSize: 16, fontWeight: 700,
                ...(todayGymSkipped
                  ? { background: 'var(--soft)', border: 'none', color: 'var(--ink)' }
                  : { border: 'none', background: 'var(--grad)', color: 'var(--on-accent)' }),
                letterSpacing: '0.04em', textTransform: 'uppercase', cursor: 'pointer', opacity: starting ? 0.7 : 1,
              }}>
                {starting ? 'Starting…' : todayGym ? 'Open today\u2019s session' : todayGymSkipped ? 'Train anyway' : swappedTo ? `Start ${swappedTo}` : 'Start gym session'}
              </button>
              {swappedTo && (
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)' }}>
                  You picked {swappedTo} for today. {today.name} moves to later in the week once you log a set.{' '}
                  <button onClick={() => startGym(true)} disabled={starting} style={{ minHeight: 44, padding: 0, border: 'none', background: 'none', color: 'var(--ink)', font: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>Do {today.name} instead</button>
                </p>
              )}
              {startError && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--red-ink)' }}>{startError}</p>}
            </>
          )}
        </div>

        {/* ── THE WEEK ── */}
        {!waiting && <>
        <p style={{ ...eyebrow, letterSpacing: '0.14em', marginTop: 4 }}>This week</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: -8 }}>
          {week.map((d, i) => {
            const r = runOn(d.date); const g = gymOn(d.date); const isToday = d.date === day;
            const rs = !r && runSkipped(d.date); const gs = gymSkipped(d.date);
            const status = d.rest ? 'REST' : g ? 'DONE' : gs ? 'SKIPPED' : isToday ? 'TODAY' : d.caughtUp ? 'CAUGHT UP' : d.status === 'missed' ? 'MISSED' : '';
            const detail = d.rest ? '' : [
              r && `Run ${r.km} km${r.secs ? ` · ${fmtTime(r.secs)}` : ''}`, rs && 'Run skipped',
              d.movedFrom && `From ${d.movedFrom}`, g && 'Gym done', gs && 'Gym skipped', !r && !rs && !g && !gs && !d.movedFrom && d.focus,
            ].filter(Boolean).join(' · ');
            return (
              <button key={d.date} className="gd-row" disabled={d.rest} onClick={() => setOpenDay(d.date)} aria-label={d.rest ? undefined : `${d.day} ${d.name}: see the session`} style={{
                width: '100%', textAlign: 'left', color: 'var(--ink)', cursor: d.rest ? 'default' : 'pointer', font: 'inherit',
                animationDelay: `${0.3 + i * 0.07}s`, display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderRadius: 18,
                background: d.rest ? 'transparent' : isToday ? 'var(--soft)' : 'var(--card)',
                border: isToday ? '2px solid var(--ember)' : d.rest ? '1px dashed var(--line)' : '1px solid var(--line)',
              }}>
                <span style={{ width: 40, fontSize: 13, fontWeight: 700, color: isToday ? 'var(--ember)' : 'var(--ink-3)' }}>{d.day.toUpperCase()}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: d.rest ? 'var(--ink-2)' : 'var(--ink)' }}>{d.rest ? 'Rest' : d.name}</span>
                  {detail && <span style={{ display: 'block', fontSize: 13, color: 'var(--ink-2)', marginTop: 2 }}>{detail}</span>}
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', color: g ? 'var(--ink)' : gs ? 'var(--ink-3)' : isToday ? 'var(--ember)' : 'var(--ink-3)' }}>{status}</span>
                {!d.rest && <span aria-hidden="true" style={{ color: 'var(--ink-3)', fontSize: 18 }}>&rsaquo;</span>}
              </button>
            );
          })}
        </div>

        {week.dropped.length > 0 && (
          <p style={{ margin: '-8px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)' }}>
            No days left this week for {week.dropped.join(' and ')}. Next week starts fresh on Monday.
          </p>
        )}
        </>}
        <button onClick={() => router.push('/history')} style={{ ...linkBtn, alignSelf: 'flex-start', marginTop: -8, padding: 0, color: 'var(--ink)' }}>
          All past workouts &rsaquo;
        </button>

        {own && !noPlan && (
          <button onClick={() => setEditing(true)} style={{ minHeight: 56, borderRadius: 18, border: 'none', background: 'var(--soft)', color: 'var(--ink)', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>Change my plan</button>
        )}

        {/* ── RUNS ── */}
        <div style={{ ...card, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ ...eyebrow, letterSpacing: '0.14em' }}>{own ? 'Runs' : 'Morning runs'}</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            {[[best3k ? fmtTime(best3k) : '–', 'Best 3 km', true], [weekKm.toFixed(1), 'Km this week'], [String(runs.length), 'Runs logged']].map(([v, l, gold]) => (
              <div key={l} style={{ background: 'var(--soft)', borderRadius: 18, padding: '14px 12px' }}>
                <div className="gd-disp" style={{ fontSize: 24, fontWeight: 700, color: gold ? 'var(--ember)' : 'var(--ink)' }}>{v}</div>
                <div style={{ ...eyebrow, marginTop: 4 }}>{l}</div>
              </div>
            ))}
          </div>
          {own && <button onClick={() => setSheet(true)} style={{ minHeight: 48, borderRadius: 14, border: 'none', background: 'var(--soft)', color: 'var(--ink)', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>{todayRun ? 'Edit today\u2019s run' : 'Log a run'}</button>}
          {runs.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-2)' }}>{loading ? 'Loading…' : 'No runs yet. Your first one sets the bar.'}</p>
          ) : runs.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5).map((r) => (
            <div key={r.date} style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 }}>
              <span style={{ flex: 1 }}>{new Date(r.date + 'T12:00:00').toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              <span style={{ color: 'var(--ink-2)' }}>{r.km} km{r.secs ? ` · ${fmtTime(r.secs)} · ${fmtPace(r.secs, r.km)}/km` : ''}</span>
              {r.feel && <span style={{ ...chip(false), padding: '4px 10px' }}>{r.feel}</span>}
            </div>
          ))}
        </div>

        {!own && <button onClick={() => router.push('/coach')} style={{
          minHeight: 56, padding: '0 18px', borderRadius: 18, border: '1px dashed var(--line)', background: 'transparent',
          color: 'var(--ink)', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <span><span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>Build a one-off session</span>
            <span style={{ display: 'block', fontSize: 13, color: 'var(--ink-2)', marginTop: 2 }}>For days off-plan</span></span>
          <span aria-hidden="true" style={{ fontSize: 20 }}>&rsaquo;</span>
        </button>}
      </div>

      {openDay && (() => {
        const d = week.find((x) => x.date === openDay);
        if (!d || d.rest) return null;
        return (
          <DaySheet day={d} isToday={d.date === day} starting={starting} error={startError}
            logs={train.filter((l) => l.date === d.date && !isRunLog(l))}
            onStart={() => startGym(!!swappedTo)} onClose={() => setOpenDay(null)}
            todayName={today.rest ? null : today.name}
            onSwap={d.status === 'planned' && !todayGym && !todayGymSkipped ? () => startInstead(d) : null}
            onMakeUp={d.status === 'missed' && !d.caughtUp && restToday && today.status !== 'today' ? () => startMakeUp(d.date) : null} />
        );
      })()}
      {sheet && <RunSheet userId={userId} date={day} existing={todayRun} skipped={todayRunSkipped} best3k={best3k} onClose={() => setSheet(false)} onSaved={() => { setSheet(false); load(); }} />}
      {editing && own && !loading && !loadError && <MyPlanEditor userId={userId} logs={logs} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />}
      {wantsCheck && <DataCheck logs={rawLogs} plan={activePlan} error={loadError} />}
      <BottomNav />
    </div>
  );
}

// /plan?check=1: the newest workouts exactly as the server sent them. For finding
// out why Plan and the server disagree; nothing links to it.
function DataCheck({ logs, plan, error }) {
  const rows = logs.filter((l) => l && l.planId !== 'run').slice().sort((a, b) => (String(a.date) < String(b.date) ? 1 : -1)).slice(0, 12);
  const line = { margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--ink)', overflowWrap: 'anywhere' };
  return (
    <div style={{ ...card, margin: '20px 20px 0', padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p style={eyebrow}>Data check &middot; {logs.length} entries</p>
      <p style={line}>Last load: {error || 'ok'}</p>
      <p style={line}>Session: {plan ? `${plan.name} | ${plan.date} | ${plan.id}` : 'none'}</p>
      {rows.map((l, i) => <p key={i} style={line}>{String(l.date)} | {l.planName || 'no name'} | {l.exName} | {l.planId}</p>)}
    </div>
  );
}

function RunSheet({ userId, date, existing, skipped, best3k, onClose, onSaved }) {
  const [km, setKm] = useState(existing?.km ?? 3);
  const [otherKm, setOtherKm] = useState('');
  const [time, setTime] = useState(existing?.secs ? fmtTime(existing.secs) : '');
  const [feel, setFeel] = useState(existing?.feel ?? 'Easy');
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dist = km === 'other' ? parseFloat(otherKm) : km;
  const secs = parseRunTime(time);
  const timeBad = time.trim() !== '' && secs === null;

  async function save() {
    if (!(dist > 0)) { setError('Pick a distance.'); return; }
    if (timeBad) { setError('That time didn\u2019t make sense. Try 16:12.'); return; }
    setSaving(true); setError('');
    try {
      await saveRun({ userId, date, km: dist, secs, feel });
      onSaved();
    } catch (e) {
      setError('Run not saved. Check your connection and try again.');
      captureError(e, { screen: 'plan', action: 'save-run' });
    } finally { setSaving(false); }
  }

  // The second action: skip a run you didn't do, or undo one logged or skipped by mistake.
  const alt = existing
    ? { label: 'Remove this run', act: () => clearRun({ userId, date }), what: 'clear-run' }
    : skipped
      ? { label: 'Undo skip', act: () => clearRun({ userId, date }), what: 'clear-run' }
      : { label: 'I didn\u2019t run today', act: () => skipRun({ userId, date }), what: 'skip-run' };
  async function doAlt() {
    setBusy(true); setError('');
    try { await alt.act(); onSaved(); } catch (e) {
      setError('Couldn\u2019t save that. Check your connection and try again.');
      captureError(e, { screen: 'plan', action: alt.what });
    } finally { setBusy(false); }
  }

  const sel = (on) => ({ ...chip(on), minHeight: 44, padding: '0 18px', fontSize: 15 });
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div role="dialog" aria-label="Log a run" onClick={(e) => e.stopPropagation()} style={{
        width: '100%', maxWidth: 480, background: 'var(--card)', borderTop: '1px solid var(--line)', borderRadius: '26px 26px 0 0',
        padding: '18px 22px calc(24px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 18,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div>
            <p style={{ ...eyebrow, letterSpacing: '0.14em', marginBottom: 6 }}>Morning run</p>
            <h2 className="gd-title" style={{ fontSize: 44 }}>Log run.</h2>
          </div>
          <button onClick={onClose} style={{ minHeight: 44, minWidth: 44, background: 'none', border: 'none', color: 'var(--ink-2)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Close</button>
        </div>

        <div>
          <p style={{ ...eyebrow, letterSpacing: '0.14em', marginBottom: 10 }}>Distance</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[3, 4, 5].map((d) => <button key={d} onClick={() => setKm(d)} style={sel(km === d)}>{d} km</button>)}
            <button onClick={() => setKm('other')} style={sel(km === 'other')}>Other</button>
          </div>
          {km === 'other' && (
            <label style={{ display: 'block', marginTop: 10 }}>
              <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}>Distance in km</span>
              <input inputMode="decimal" value={otherKm} onChange={(e) => setOtherKm(e.target.value)} placeholder="km, e.g. 6.5" style={field} />
            </label>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <label>
            <span style={{ ...eyebrow, letterSpacing: '0.14em', display: 'block', marginBottom: 8 }}>Time</span>
            <input value={time} onChange={(e) => setTime(e.target.value)} inputMode="numeric" placeholder="16:12" aria-invalid={timeBad} style={{ ...field, borderColor: timeBad ? 'var(--red)' : 'var(--line)' }} />
          </label>
          <div>
            <span style={{ ...eyebrow, letterSpacing: '0.14em', display: 'block', marginBottom: 8 }}>Pace</span>
            <div className="gd-disp" style={{ height: 56, display: 'flex', alignItems: 'center', fontSize: 24, fontWeight: 700 }}>
              {secs && dist > 0 ? fmtPace(secs, dist) : '–'}<span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-2)', marginLeft: 6 }}>/km</span>
            </div>
          </div>
        </div>

        <div>
          <p style={{ ...eyebrow, letterSpacing: '0.14em', marginBottom: 10 }}>How did it feel?</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            {[['Easy', 'could chat'], ['OK', 'working'], ['Hard', 'pushing']].map(([f, hint]) => (
              <button key={f} onClick={() => setFeel(f)} style={{ ...chip(feel === f), borderRadius: 18, minHeight: 64, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
                <span style={{ fontSize: 15 }}>{f}</span><span style={{ fontSize: 12, fontWeight: 500, opacity: 0.8 }}>{hint}</span>
              </button>
            ))}
          </div>
        </div>

        {best3k && <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)' }}>Your best 3 km is {fmtTime(best3k)}. Easy runs should feel like you could talk in full sentences.</p>}
        {error && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--red-ink)' }}>{error}</p>}

        <button onClick={save} disabled={saving} className="gd-slant" style={{
          minHeight: 58, border: 'none', background: 'var(--grad)', color: 'var(--on-accent)', fontSize: 16, fontWeight: 700,
          letterSpacing: '0.04em', textTransform: 'uppercase', cursor: 'pointer', opacity: saving ? 0.7 : 1,
        }}>{saving ? 'Saving…' : existing ? 'Save changes' : 'Save run'}</button>
        <button onClick={doAlt} disabled={busy || saving} style={{
          minHeight: 48, marginTop: -6, background: 'none', border: 'none', color: 'var(--ink-2)', fontSize: 14, fontWeight: 600,
          cursor: 'pointer', opacity: busy ? 0.6 : 1,
        }}>{busy ? 'Saving…' : alt.label}</button>
      </div>
    </div>
  );
}

const field = {
  width: '100%', height: 56, boxSizing: 'border-box', borderRadius: 16, border: '1px solid var(--line)',
  background: 'var(--soft)', color: 'var(--ink)', padding: '0 16px', fontSize: 22, fontWeight: 700,
  fontFamily: 'var(--font-display), sans-serif',
};
