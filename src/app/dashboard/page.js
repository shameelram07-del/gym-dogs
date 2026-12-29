'use client';
import { todayISO, toLocalISO, onDayChange } from '@/lib/day';
import { setVolume } from '@/lib/sets';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useMsal, useMounted, useUserId } from '@/lib/me';
import BottomNav from '@/components/BottomNav';
import QuoteCard from '@/components/QuoteCard';
import Reveal from '@/components/Reveal';
import { trainingLogs, sorenessOn, saveSoreness, SORENESS, readLogs } from '@/lib/runs';
import { chip as chipStyle } from '@/lib/ui';
import { readiness as readinessOf, goalCheck } from '@/lib/gymDaddy';
import GymDaddyCard from '@/components/GymDaddyCard';
import DayReviewCard from '@/components/DayReviewCard';
import { dayReview } from '@/lib/dayReview';
import { captureError, breadcrumb } from '@/lib/monitoring';
import { pickPlan } from '@/lib/plan';
import { planBase, rolledWeek, publishToday, isStaleWeekPublish } from '@/lib/weekPlan';
import { sessionFromLogs } from '@/lib/myPlan';
import { loadLogs, cachedLogs } from '@/lib/logStore';
import { hasBuiltInPlan, personKey, coachContext } from '@/lib/people';

const API = 'https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api';

// Fetch JSON from the API without letting one bad response take the whole
// dashboard down. An error body isn't JSON, so calling res.json() on it throws
// "Unexpected end of JSON input" — returns null instead, and the caller carries on.
const LOAD_TIMEOUT_MS = 20000;
async function getJson(url, key, label) {
  try {
    // A cold or stuck API used to leave Home on dashes with no Gym Daddy and no
    // error. Give up after 20 s so the retry message can show.
    const res = await fetch(url, { headers: { 'x-functions-key': key }, signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
    if (!res.ok) {
      console.error(`Dashboard: ${label} failed (${res.status} ${res.statusText})`);
      captureError(new Error(`${label} failed (${res.status})`), {
        screen: 'dashboard', action: 'load', endpoint: label, status: res.status,
      });
      return null;
    }
    return await res.json();
  } catch (err) {
    console.error(`Dashboard: ${label} failed`, err);
    captureError(err, { screen: 'dashboard', action: 'load', endpoint: label });
    return null;
  }
}

const HERO_IMAGES_ON = false;
const HERO_DEFAULT = '/hero/default.webp';
// Keyword in the session name or focus -> picture. Add a file to /public/hero
// with one of these names and it is picked up; no code change needed.
const HERO_KEYS = [
  ['push', /push|chest|bench|shoulder|tricep/],
  ['pull', /pull|back|row|bicep|lat/],
  ['legs', /leg|squat|glute|quad|hamstring|lower/],
  ['core', /core|abs/],
  ['cardio', /cardio|run|conditioning|hiit/],
  ['full', /full|total/],
];
function heroImageFor(plan) {
  if (!plan) return '/hero/rest.webp';
  const text = `${plan.name || ''} ${plan.focus || plan.tag || ''}`.toLowerCase();
  const hit = HERO_KEYS.find(([, re]) => re.test(text));
  return hit ? `/hero/${hit[0]}.webp` : HERO_DEFAULT;
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Morning';
  if (h < 17) return 'Afternoon';
  return 'Evening';
}

function titleCase(s) {
  if (!s) return s;
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

// Some Entra accounts have their display name set to the account GUID —
// don't greet people with "Good morning, 6d765ac9-…".
const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function looksLikeGuid(s) {
  return !!s && GUID_RE.test(s.trim());
}

// Pull the sets out of a gymLogs doc. Workout saves them as a JSON string in
// `sets_data`, but older docs may have an `exercises` array — handle both.
function logSets(log) {
  try {
    if (log.sets_data) return JSON.parse(log.sets_data);
  } catch (e) {
    // Not expected — a doc we wrote ourselves failing to parse means that
    // session's volume silently reads as zero across the whole app.
    captureError(e, { screen: 'dashboard', action: 'parse-sets' });
  }
  return log.exercises?.flatMap((e) => e.sets || []) || [];
}

function logVolume(log) {
  return logSets(log).reduce(
    (s, set) => s + setVolume(set, log.exName), 0
  );
}

// ── Level / XP, computed from training logs (no backend field needed) ──
// 50 XP per session + 1 XP per 100kg lifted. Each level needs 200 × level XP.
const LEVEL_TITLES = ['Pup', 'Young Dog', 'Trainee', 'Working Dog', 'Strong Dog', 'Beast', 'Big Dog', 'Alpha', 'Top Dog', 'Legend'];
function computeLevel(allLogs) {
  const sessions = new Set(allLogs.map((l) => l.date?.split('T')[0]).filter(Boolean)).size;
  const volume = allLogs.reduce((sum, log) => sum + logVolume(log), 0);
  const totalXp = sessions * 50 + Math.round(volume / 100);
  let level = 1, into = totalXp, need = 200;
  while (into >= need) { into -= need; level++; need = 200 * level; }
  return {
    level,
    title: LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)],
    totalXp,
    xpInto: into,
    xpToNext: need - into,
    pct: Math.round((into / need) * 100),
  };
}

// Count-up number that animates when `value` first arrives.
function CountUp({ value, format }) {
  const [display, setDisplay] = useState(0);
  const raf = useRef(null);
  useEffect(() => {
    const target = typeof value === 'number' ? value : parseFloat(value) || 0;
    const t0 = performance.now();
    const ms = 900;
    cancelAnimationFrame(raf.current);
    const step = (t) => {
      const p = Math.min((t - t0) / ms, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(target * eased));
      if (p < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value]);
  if (format === 'k' && display >= 1000) return <>{(display / 1000).toFixed(1)}k</>;
  return <>{display}</>;
}

// Types text out character by character with a blinking caret — mockup port.
// Give it key={text}: new words then start from the first letter.
function TypeText({ text }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!text) return;
    const iv = setInterval(() => {
      setN((v) => {
        if (v >= text.length) { clearInterval(iv); return v; }
        return v + 2;
      });
    }, 18);
    return () => clearInterval(iv);
  }, [text]);
  const doneTyping = n >= (text?.length || 0);
  return (
    <>
      {text?.slice(0, n)}
      {!doneTyping && (
        <span style={{
          display: 'inline-block', width: 2, height: 14, background: 'var(--on-dark-2)',
          marginLeft: 2, verticalAlign: '-2px', animation: 'gdBlink 1s steps(1) infinite',
        }} />
      )}
    </>
  );
}

function Avatar({ name, size = 42, fontSize = 15, onClick }) {
  const initial = (name || 'S').charAt(0).toUpperCase();
  // IGNITE: slowly-rotating conic gradient ring around the avatar
  return (
    <div
      onClick={onClick}
      style={{
        width: size + 6, height: size + 6, borderRadius: '50%', padding: 3,
        background: 'conic-gradient(from 210deg, var(--ice), var(--steel), var(--vio), var(--ice))',
        animation: 'gdSpin 9s linear infinite',
        flexShrink: 0, cursor: onClick ? 'pointer' : 'default',
      }}
    >
      <div style={{
        width: '100%', height: '100%', borderRadius: '50%', background: 'var(--soft)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize, fontWeight: 700, color: 'var(--ink)',
        animation: 'gdSpin 9s linear infinite reverse',
      }}>
        {initial}
      </div>
    </div>
  );
}

const card = {
  background: 'var(--card)',
  border: '1px solid var(--line)',
  borderRadius: 26,
  padding: 18,
  marginBottom: 14,
  boxShadow: 'var(--shadow-card)',
};

// Premium stroke icons — replace the emoji look
const Icon = {
  bolt: (c = 'var(--accent)') => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2L4.5 12.5h6L11 22l8.5-10.5h-6L13 2z" /></svg>
  ),
  dumbbell: (c = 'var(--accent-strong)') => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round"><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" /></svg>
  ),
  bowl: (c = 'var(--accent-strong)') => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 11h16a8 8 0 0 1-16 0z" /><path d="M9 11c0-4 2-6 6-8" /></svg>
  ),
  flame: (c = 'var(--orange)') => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-2px' }}><path d="M12 22c4 0 7-2.7 7-7 0-3-2-5.5-3.5-7C15 10 14 11 13 11c0-3-1-6-4-8 .5 3-1 5-2.5 7C5 11.7 5 13 5 15c0 4.3 3 7 7 7z" /></svg>
  ),
  sparkle: (c = 'var(--on-dark-2)') => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z" /></svg>
  ),
};

const eyebrow = {
  fontSize: 11, fontWeight: 700, letterSpacing: '0.09em',
  color: 'var(--ink-3)', textTransform: 'uppercase', margin: 0,
};

export default function DashboardPage() {
  const { accounts } = useMsal();
  const router = useRouter();

  const [userName, setUserName]     = useState(() => {
    const a = accounts[0];
    return titleCase(a?.name && a.name !== 'unknown' && !looksLikeGuid(a.name) ? a.name : a?.username?.split('@')[0] || '');
  });
  const userId = useUserId();
  const [weekStats, setWeekStats]   = useState({ sessions: null, kgLifted: null, streak: null });
  const [weekDays, setWeekDays]     = useState([]); // [{label, dayNum, trained, isToday}]
  const [levelInfo, setLevelInfo]   = useState(null);
  const [xpAnimated, setXpAnimated] = useState(false);
  const [todayPlan, setTodayPlan]   = useState(null);
  const [doneToday, setDoneToday]   = useState(false);
  const [coachNote, setCoachNote]   = useState(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [askedWhy, setAskedWhy]     = useState(false);
  const [readiness, setReadiness]   = useState(null);
  const [logsStale, setLogsStale]   = useState(false); // the last fetch of workouts failed
  const [weekLogs, setWeekLogs]     = useState(null); // every gymLogs entry (skips too), for the rolled week
  const [reviewAi, setReviewAi]     = useState({}); // AI verdict per reviewed date: { [date]: { score, text } }
  const [reviewHidden, setReviewHidden] = useState('');
  const [gdBase, setGdBase]         = useState(null); // Gym Daddy inputs: { logs, weighIns, goalWeight }
  const [sore, setSore]             = useState(null); // this morning's check-in: 'none' | 'bit' | 'very' | null
  const [soreError, setSoreError]   = useState('');
  const [showSetup, setShowSetup]   = useState(false); // gentle onboarding nudge
  const [sessionOpen, setSessionOpen] = useState(false); // expandable exercise list
  const [starting, setStarting] = useState(false);
  // The greeting, date and today's session depend on the phone's clock, and the
  // page is pre-built on a server with another date: draw them only once
  // mounted, or React logs a hydration mismatch (error #418) on every visit.
  const mounted = useMounted();
  const [startError, setStartError] = useState('');
  const [heroFailed, setHeroFailed] = useState(null);     // which hero image 404'd
  const [loading, setLoading]       = useState(true);
  // The local date this screen was built for — changes on rollover, which re-renders the header date too.
  const [day, setDay] = useState(todayISO());

  const dismissSetup = () => {
    setShowSetup(false);
    // Deliberate: private mode blocks localStorage. Worst case the nudge
    // reappears next visit.
    try { localStorage.setItem(personKey('gd-setup-dismissed', userId), userId); } catch (e) {}
  };

  // uidArg lets loadDashboardData pass the id it was called with, so the backend
  // always has a user to cost-cap and personalise against.
  async function askCoach(promptText, uidArg, onboarding) {
    const who = uidArg || userId;
    // Standing context for every Home note: never advise lifts that load an injury.
    promptText = `${promptText} ${coachContext(who, onboarding || gdBase?.onboarding)}`.trim();
    setCoachLoading(true);
    try {
      const res = await fetch(`${API}/aiCoach`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-functions-key': process.env.NEXT_PUBLIC_AI_COACH_KEY || '' },
        // The function contract is inconsistent between screens — send both
        // keys and accept either response shape.
        body: JSON.stringify({ message: promptText, prompt: promptText, userId: who }),
      });
      if (!res.ok) {
        // 429 is the AI budget refusing, not a fault. The card just keeps
        // whatever it had — an ambient note nobody asked for should never turn
        // into an error, and it should not repeat the backend's refusal either.
        if (res.status !== 429) {
          captureError(new Error(`aiCoach failed (${res.status})`), {
            screen: 'dashboard', action: 'coach-note', endpoint: 'aiCoach', status: res.status,
          });
        }
        return;
      }
      // Deliberate: only reached on a 2xx, so a non-JSON error body can't land
      // here as a SyntaxError.
      const data = await res.json();
      const text = data.reply || data.message || (typeof data === 'string' ? data : null);
      if (text) setCoachNote(text);
    } catch (err) {
      captureError(err, { screen: 'dashboard', action: 'coach-note', endpoint: 'aiCoach' });
    } finally { setCoachLoading(false); }
  }

  async function loadDashboardData(uid) {
    breadcrumb('dashboard load started');
    try {
      // This phone's copy shows at once, and stands in if the server can't be reached.
      const saved = cachedLogs(uid);
      if (saved) setWeekLogs((was) => was || readLogs(saved));
      let sent = saved;
      try { sent = await loadLogs(uid); setLogsStale(false); } catch (e) {
        setLogsStale(true);
        captureError(e, { screen: 'dashboard', action: 'load', endpoint: 'gymLogs' });
      }
      const logs = sent && readLogs(sent); // null = couldn't load, and no copy
      const allLogs = trainingLogs(logs); // skipped days are not training
      // Never [] for a failed load: that reads as "nothing done this week".
      setWeekLogs((was) => logs || was);

      const now = new Date();
      // Week starts Monday
      const weekStart = new Date(now);
      const dow = (now.getDay() + 6) % 7; // 0 = Monday
      weekStart.setDate(now.getDate() - dow);
      weekStart.setHours(0, 0, 0, 0);

      const trainedDates = new Set(allLogs.map((l) => l.date?.split('T')[0]).filter(Boolean));
      const dayLabels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
      const days = dayLabels.map((label, i) => {
        const d = new Date(weekStart);
        d.setDate(weekStart.getDate() + i);
        const iso = toLocalISO(d);
        return {
          label,
          dayNum: d.getDate(),
          iso,
          trained: trainedDates.has(iso),
          isToday: d.toDateString() === now.toDateString(),
        };
      });
      setWeekDays(days);

      const thisWeekLogs = allLogs.filter(l => new Date(l.date) >= weekStart);
      const weekSessions = new Set(thisWeekLogs.map((l) => l.date?.split('T')[0]).filter(Boolean)).size;
      const totalKg = thisWeekLogs.reduce((sum, log) => sum + logVolume(log), 0);

      let streak = 0;
      const sortedDates = [...trainedDates].sort().reverse();
      let checkDate = new Date();
      checkDate.setHours(0, 0, 0, 0);
      for (const d of sortedDates) {
        const logDate = new Date(d);
        logDate.setHours(0, 0, 0, 0);
        const diff = Math.round((checkDate - logDate) / 86400000);
        if (diff <= 1) { streak++; checkDate = logDate; }
        else break;
      }

      setWeekStats({ sessions: weekSessions, kgLifted: Math.round(totalKg), streak });
      setLevelInfo(computeLevel(allLogs));
      setTimeout(() => setXpAnimated(true), 150);

      const plans = !hasBuiltInPlan(uid) ? sessionFromLogs(logs) : await getJson(
        `${API}/workoutPlans?userId=${uid}`,
        process.env.NEXT_PUBLIC_PLANS_API_KEY || '',
        'workoutPlans'
      );
      setTodayPlan(pickPlan(plans, now));

      const profileData = await getJson(
        `${API}/userProfiles?userId=${uid}`,
        process.env.NEXT_PUBLIC_PROFILES_API_KEY || '',
        'userProfiles'
      );
      // Find THIS user's profile — [0] could be someone else's once more users exist.
      const profile = Array.isArray(profileData)
        ? profileData.find((p) => p.userId === uid)
        : profileData;

      // A new person has no profile until something is saved; they still get the card.
      if (!profile && !hasBuiltInPlan(uid) && Array.isArray(logs)) setGdBase({ logs: allLogs, weighIns: [], nutritionLog: [], nutrition: null });
      if (profile && !profile.error && logs) {
        // Readiness and goals are worked out from real training, every load
        // (the old profile.readiness was a stored number nothing updated).
        const soreToday = sorenessOn(Array.isArray(logs) ? logs : [], todayISO());
        setSore(soreToday);
        setReadiness(readinessOf(allLogs, todayISO(), { soreness: soreToday }).score);
        setGdBase({ logs: allLogs, weighIns: profile.weighIns || [], goalWeight: profile.goalWeight, nutritionLog: profile.nutritionLog || [], nutrition: profile.nutrition || null, onboarding: profile.onboarding || null });
      }
      if (profile && !profile.error) {
        if (profile.name && profile.name.length < 50 && !looksLikeGuid(profile.name)) {
          setUserName(titleCase(profile.name));
        }
        setDoneToday(profile.lastWorkoutDate === todayISO());
      }

      // The email save that used to live here referenced an `account` variable
      // that isn't in this function's scope, so it threw a ReferenceError on
      // every single load and the surrounding catch ate it. `EmailCapture`
      // (rendered app-wide inside MsalProvider) does this job properly now.

      // Nudge (not force) onboarding if it has never been completed —
      // skipped if done on this device or previously dismissed.
      // Deliberate: localStorage throws in private mode; the nudge just doesn't show.
      try {
        const done = (profile && !profile.error && profile.onboardingComplete)
          || localStorage.getItem(personKey('gd-onboarded', uid)) === uid;
        const dismissed = localStorage.getItem(personKey('gd-setup-dismissed', uid)) === uid;
        if (!done && !dismissed) setShowSetup(true);
      } catch (e) {}


      askCoach(`Give a short motivational coach note (1 sentence, max 12 words) for someone with a ${streak}-day streak who has done ${weekSessions} sessions this week.`, uid, profile?.onboarding);

    } catch (err) {
      // This catch is the reason this whole brief exists: it swallowed a
      // TypeError on every load for weeks and the screen just quietly did half
      // its job. Anything that lands here is a bug, not a condition.
      console.error('Dashboard load error:', err);
      captureError(err, { screen: 'dashboard', action: 'load' });
    } finally {
      setLoading(false);
    }
  }

  // Declared after loadDashboardData so the effect never reads it before it exists.
  useEffect(() => {
    if (!userId) return;
    (async () => { await loadDashboardData(userId); })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // A phone left on this screen overnight must not keep showing yesterday: when
  // the local day changes, reload so the week strip, streak, today's plan and
  // the done-today tick are all worked out against the new date.
  useEffect(() => {
    if (!userId) return;
    return onDayChange(day, (next) => {
      setDay(next);
      setDoneToday(false);
      loadDashboardData(userId);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, userId]);

  // The signal came back, or the app was reopened, after a failed load.
  useEffect(() => {
    if (!userId || !logsStale) return;
    const again = () => { if (document.visibilityState === 'visible') loadDashboardData(userId); };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('online', again);
    return () => { document.removeEventListener('visibilitychange', again); window.removeEventListener('online', again); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, logsStale]);

  async function startSession() {
    setStartError('');
    if (!effPlan?.fromWeekPlan) { router.push('/workout'); return; }
    setStarting(true);
    try {
      await publishToday(userId, todayRolled);
      router.push('/workout');
    } catch (e) {
      setStartError('Couldn\u2019t start today\u2019s session. Check your connection and try again.');
      captureError(e, { screen: 'dashboard', action: 'publish-week-plan' });
    } finally { setStarting(false); }
  }

  function handleAskWhy() {
    if (coachLoading) return;
    setAskedWhy(true);
    askCoach(`Explain in 2 short sentences the reasoning behind today's training recommendation for someone with a ${weekStats.streak || 0}-day streak, ${weekStats.sessions || 0} sessions this week and readiness score ${readiness || 'unknown'}.`);
  }

  // ── Day review: today's from 7 pm; yesterday's before noon if it wasn't seen. ──
  // Above the `mounted` early return on purpose: hooks must run on every render.
  const rvNow = new Date();
  const hourNow = rvNow.getHours();
  const rvToday = toLocalISO(rvNow);
  const yesterdayStr = toLocalISO(new Date(rvNow.getFullYear(), rvNow.getMonth(), rvNow.getDate() - 1));
  const lsKey = (k) => personKey(k, userId);
  const lsGet = (k) => { try { return localStorage.getItem(lsKey(k)); } catch (e) { return null; } };
  // Nothing logged ever = a new person: there is no day to review yet.
  const reviewDate = !mounted || !gdBase || !weekLogs || (!weekLogs.length && !hasBuiltInPlan(userId)) ? null
    : hourNow >= 19 ? rvToday
    : hourNow < 12 && !lsGet(`gd-review-seen-${yesterdayStr}`) ? yesterdayStr : null;
  const review = reviewDate && reviewHidden !== reviewDate && lsGet(`gd-review-dismissed-${reviewDate}`) !== '1'
    ? dayReview({ userId, date: reviewDate, logs: weekLogs, nutritionLog: gdBase.nutritionLog, nutrition: gdBase.nutrition })
    : null;
  // One AI line per day, cached on the phone; asked again only if the score changes.
  const cachedVerdict = (() => {
    if (!review) return null;
    const mem = reviewAi[review.date];
    if (mem && mem.score === review.score) return mem.text;
    try { const c = JSON.parse(lsGet(`gd-review-ai-${review.date}`) || 'null'); return c && c.score === review.score ? c.text : null; } catch (e) { return null; }
  })();
  const reviewKey = review ? `${review.date}:${review.score}` : '';
  useEffect(() => {
    if (!review) return;
    // Seen tonight, so it won't come back tomorrow morning.
    if (review.date === rvToday) { try { localStorage.setItem(lsKey(`gd-review-seen-${rvToday}`), '1'); } catch (e) {} }
    if (cachedVerdict || !userId) return;
    let cancelled = false;
    (async () => {
      try {
        const prompt = `You are Gym Daddy, a straight-talking but warm gym coach. In at most 2 short sentences (35 words max), review ${userName || 'this person'}'s day and name the one thing to do tomorrow. Facts: ${review.facts} ${coachContext(userId, gdBase?.onboarding)}`;
        const res = await fetch(`${API}/aiCoach`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-functions-key': process.env.NEXT_PUBLIC_AI_COACH_KEY || '' },
          body: JSON.stringify({ message: prompt, prompt, userId }),
        });
        if (!res.ok) {
          if (res.status !== 429) captureError(new Error(`aiCoach failed (${res.status})`), { screen: 'dashboard', action: 'day-review', endpoint: 'aiCoach', status: res.status });
          return;
        }
        const data = await res.json();
        const text = data.reply || data.message || (typeof data === 'string' ? data : null);
        if (!text || cancelled) return;
        const entry = { score: review.score, text: String(text).trim() };
        try { localStorage.setItem(lsKey(`gd-review-ai-${review.date}`), JSON.stringify(entry)); } catch (e) {}
        setReviewAi((m) => ({ ...m, [review.date]: entry }));
      } catch (e) {
        captureError(e, { screen: 'dashboard', action: 'day-review', endpoint: 'aiCoach' });
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewKey, cachedVerdict, userId]);
  function dismissReview() {
    try { localStorage.setItem(lsKey(`gd-review-dismissed-${review.date}`), '1'); localStorage.setItem(lsKey(`gd-review-seen-${review.date}`), '1'); } catch (e) {}
    setReviewHidden(review.date);
  }

  if (!mounted) {
    return <div style={{ minHeight: '100dvh', background: 'var(--bg)' }}><BottomNav /></div>;
  }

  const today = new Date();
  const dateStr = today.toLocaleDateString('en-NZ', { weekday: 'long', month: 'long', day: 'numeric' });
  // The active plan stays active until a new one is published, so a session from
  // a previous day shouldn't be shown as today's — only surface a plan dated today.
  const planDate = todayPlan?.date || null;
  // Named todayStr, not todayISO — that would shadow the imported todayISO()
  // for the whole component, including inside loadDashboardData.
  const todayStr = toLocalISO(today);
  // Today's session after missed days have moved along (static plan until logs load).
  const base = planBase(userId, weekLogs || [], todayStr);
  const rolled = weekLogs ? rolledWeek(weekLogs, todayStr, base) : [];
  const todayRolled = rolled.find((d) => d.date === todayStr) || base.find((d) => d.date === todayStr);
  // On their own plan, but haven't made one yet.
  const needsPlan = !!weekLogs && base.custom && base.every((d) => d.rest) && !base.saved;
  // Only say "you missed it" when that day really was missed, not just pushed back.
  const reallyMissed = rolled.some((d) => d.day === todayRolled?.movedFrom && d.status === 'missed');
  const planIsToday = planDate === todayStr && !isStaleWeekPublish(todayPlan, todayStr, todayRolled);
  const publishedToday = planIsToday ? todayPlan : null;
  // Gym Daddy, worked out on every render so a check-in tap updates it at once.
  const gd = gdBase ? {
    ready: readinessOf(gdBase.logs, todayStr, { soreness: sore }),
    goals: goalCheck({ logs: gdBase.logs, weighIns: gdBase.weighIns, goalWeight: gdBase.goalWeight, today: todayStr, ownPlan: !hasBuiltInPlan(userId) }),
  } : null;
  async function checkIn(level) {
    const before = sore;
    setSore(level); setSoreError('');
    try { await saveSoreness({ userId, date: todayStr, soreness: level }); } catch (e) {
      setSore(before); setSoreError('Not saved. Check your connection and try again.');
      captureError(e, { screen: 'dashboard', action: 'soreness-checkin', endpoint: 'gymLogs' });
    }
  }
  // Nothing published for today? Fall back to the 5-day plan's session, so a
  // weekday is never a blank "Rest day"; Start publishes it (Dec 2026).
  const weekPlanned = publishedToday ? null : todayRolled;
  // Without the workouts, any session shown would be a guess.
  const waiting = !weekLogs;
  const effPlan       = waiting ? null : publishedToday || (weekPlanned && !weekPlanned.rest
    ? { name: `${weekPlanned.name} Day`, focus: weekPlanned.focus, exercises: weekPlanned.exercises, fromWeekPlan: true }
    : null);                                                           // today's session (or none)
  const stalePlan     = todayPlan && !planIsToday ? todayPlan : null; // exists but not for today
  const sessionName   = effPlan?.name      || null;
  const sessionMins   = effPlan?.duration  || null;
  const sessionFocus  = effPlan?.focus     || effPlan?.tag || null;
  const exerciseCount = effPlan?.exercises?.length || null;
  const sessionEyebrow = "Today's session";
  // Image of the day: a session-specific picture if one exists in /public/hero
  // (push.webp, pull.webp, legs.webp ...), otherwise the default. A missing
  // file falls back once to the default, then to no image at all.
  // First word solid, the rest outlined on the line below: PUSH / DAY.
  const megaWords = (sessionName || (waiting ? (loading ? 'Loading' : 'Not loaded') : needsPlan ? 'Your plan' : stalePlan && !base.custom ? 'No session' : 'Rest day')).trim().split(/\s+/);
  const megaFirst = megaWords.length > 1 ? megaWords[0] : `${megaWords[0]}.`;
  const megaRest = megaWords.length > 1 ? `${megaWords.slice(1).join(' ')}.` : '';
  // No picture yet (Shameel, Nov 2026). Flip HERO_IMAGES_ON to true once real
  // photos are in /public/hero; everything below already handles it.
  const heroWanted = HERO_IMAGES_ON ? heroImageFor(effPlan) : null;
  const heroSrc = !heroWanted || heroFailed === 'all' ? null : heroFailed === heroWanted ? HERO_DEFAULT : heroWanted;


  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--ink)', paddingBottom: 96 }}>

      {/* ── HEADER ── big greeting left, streak right. The streak is the one
          ember thing up here; everything else is ink. */}
      <div style={{ padding: '56px 22px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ ...eyebrow, letterSpacing: '0.14em' }}>{dateStr}</p>
          <h1 className="gd-disp" style={{ margin: '8px 0 0', fontSize: 42, fontWeight: 700, lineHeight: 0.96, letterSpacing: '-0.03em' }}>
            {getGreeting()}{userName ? ',' : '.'}
            {userName ? <><br />{userName.split(' ')[0]}.</> : null}
          </h1>
        </div>
        {weekStats.streak > 0 && (
          <button onClick={() => router.push('/history')} aria-label={`${weekStats.streak} day streak, view history`} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'right', flexShrink: 0 }}>
            <div className="gd-disp" style={{ fontSize: 40, fontWeight: 700, lineHeight: 1, color: 'var(--ember)' }}>{weekStats.streak}</div>
            <div style={{ ...eyebrow, letterSpacing: '0.12em', marginTop: 2 }}>day streak</div>
          </button>
        )}
      </div>

      <div style={{ padding: '0 20px' }}>

        {/* ── SETUP NUDGE ── */}
        {showSetup && (
          <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px' }}>
            <div style={{ width: 42, height: 42, borderRadius: 13, background: 'var(--accent-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="0.8" fill="var(--accent)" /></svg>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Set up your training profile</p>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ink-2)' }}>2 minutes — personalises your plan and coach</p>
            </div>
            <button onClick={() => router.push('/onboarding')} style={{ flexShrink: 0, background: 'var(--accent)', border: 'none', borderRadius: 12, padding: '9px 14px', color: 'var(--on-accent)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
              Start
            </button>
            <button onClick={dismissSetup} aria-label="Dismiss" style={{ flexShrink: 0, background: 'none', border: 'none', color: 'var(--ink-3)', fontSize: 16, cursor: 'pointer', minHeight: 44, minWidth: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', margin: '-12px -8px', padding: '0 8px' }}>
              ✕
            </button>
          </div>
        )}

        {/* ── TODAY'S SESSION ── the main event: one big word, one ember button */}
        <Reveal>
        <div className="gd-thud-card" style={{
          borderRadius: 26, padding: 0, overflow: 'hidden', marginBottom: 14,
          background: 'var(--hero-mesh)',
          border: '1px solid var(--hero-line)',
          boxShadow: 'var(--hero-glow)',
          color: 'var(--on-dark)',
          position: 'relative', isolation: 'isolate',
        }}>
          {/* Image of the day. Sits behind everything, faded into the card on
              the left so the big word always reads. Decorative, so alt="". */}
          {heroSrc && <div className="gd-slab" aria-hidden="true" />}
          {heroSrc && (
            <img
              src={heroSrc} alt="" aria-hidden="true" className="gd-hero-img"
              onError={() => setHeroFailed((f) => (f === heroWanted ? 'all' : heroWanted))}
              style={{
                position: 'absolute', right: -8, top: 0, height: 236, width: 'auto', zIndex: -1,
                WebkitMaskImage: 'linear-gradient(180deg, #000 45%, transparent 96%)',
                maskImage: 'linear-gradient(180deg, #000 45%, transparent 96%)',
                pointerEvents: 'none',
              }}
            />
          )}
          <div
            onClick={() => effPlan?.exercises?.length && setSessionOpen(o => !o)}
            style={{ padding: '22px 22px 16px', cursor: effPlan?.exercises?.length ? 'pointer' : 'default' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <p style={{ ...eyebrow, letterSpacing: '0.14em', color: 'var(--on-dark-2)' }}>{sessionEyebrow}</p>
                {/* The gap is where the picture shows; the word lands under it. */}
                <p key={sessionName || 'none'} className="gd-mega gd-thud" style={{ margin: heroSrc ? '120px 0 0' : '14px 0 0' }}>
                  {megaFirst}
                  {megaRest ? <><br /><span className="gd-outline">{megaRest}</span></> : null}
                </p>
              </div>
            </div>
            {sessionName && (
              <div style={{ display: 'flex', gap: 16, marginTop: 16, flexWrap: 'wrap', fontSize: 14, color: 'var(--on-dark-2)' }}>
                {exerciseCount && <span>{exerciseCount} exercises</span>}
                {sessionMins && <span>~{sessionMins} min</span>}
                {sessionFocus && <span>{sessionFocus}</span>}
                {effPlan?.exercises?.length ? <span style={{ color: 'var(--on-dark)', fontWeight: 600 }}>{sessionOpen ? 'Hide list' : 'See list'}</span> : null}
              </div>
            )}
            {sessionName && todayRolled?.movedFrom && todayRolled.status === 'today' && (
              <p style={{ margin: '10px 0 0', fontSize: 14, lineHeight: 1.5, color: 'var(--on-dark-2)' }}>
                Gym Daddy: {todayRolled.restsFrom
                  ? <>you did {todayRolled.restsFrom.after} yesterday, so it&rsquo;s {todayRolled.name} today. {todayRolled.restsFrom.next} comes later, once those muscles have rested.</>
                  : reallyMissed
                    ? <>you missed {todayRolled.name} on {todayRolled.movedFrom}, so it&rsquo;s today.</>
                    : <>{todayRolled.name} moved here from {todayRolled.movedFrom}.</>}
                {todayRolled.restsFrom ? '' : todayRolled.day === 'Sat' ? ' Finish it and the week is complete.' : ' The rest of the week slides along a day.'}
              </p>
            )}
          </div>

          {/* smooth unfold: the exercise list opens like Apple's product cards */}
          {effPlan?.exercises?.length > 0 && (
            <div style={{
              display: 'grid',
              gridTemplateRows: sessionOpen ? '1fr' : '0fr',
              transition: 'grid-template-rows 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
            }}>
              <div style={{ overflow: 'hidden' }}>
                <div style={{ padding: '2px 20px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {effPlan.exercises.map((ex, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 26, height: 26, borderRadius: 999, background: 'rgba(255,255,255,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.85)', flexShrink: 0 }}>{i + 1}</div>
                      <span style={{ fontSize: 14, fontWeight: 600 }}>{ex.name}</span>
                      <span style={{ marginLeft: 'auto', fontSize: 12, color: 'rgba(255,255,255,0.7)', flexShrink: 0 }}>{ex.sets} × {ex.reps}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          {effPlan ? (
            <div style={{ padding: '0 22px 22px' }}>
              {doneToday ? (
                <div style={{ width: '100%', borderRadius: 17, background: 'var(--on-dark-soft)', color: 'var(--on-dark)', padding: 15, fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--on-dark)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12.5l5 5L20 6.5" /></svg>
                  Completed today
                </div>
              ) : (
                /* THE accent on this screen. Nothing else on Home is a filled ember. */
                <button onClick={startSession} disabled={starting} className="gd-slant" style={{
                  width: '100%', border: 'none', borderRadius: 0, minHeight: 58, letterSpacing: '0.04em', textTransform: 'uppercase',
                  background: 'var(--grad)', color: 'var(--on-accent)', padding: '0 16px', fontSize: 17, fontWeight: 700,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                  }}>
                  {starting ? 'Starting…' : 'Start session'}
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </button>
              )}
              {startError && <p role="alert" style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--red-ink)' }}>{startError}</p>}
            </div>
          ) : (
            <div style={{ padding: '0 20px 20px' }}>
              <div style={{ background: 'rgba(255,255,255,0.10)', borderRadius: 14, padding: 14, textAlign: 'center', color: 'rgba(255,255,255,0.75)', fontSize: 13, fontWeight: 600, lineHeight: 1.5 }}>
                {waiting ? (loading ? 'Checking what you have done so far.' : 'Couldn\u2019t load your workouts. This is a loading problem, not a missed workout. Check your signal and try again.') : needsPlan ? 'Pick your training days and exercises. It takes a couple of minutes.' : base.custom ? 'Nothing planned today. Rest up.' : stalePlan ? 'No session set for today yet — check the Train tab or ask your coach.' : 'No session assigned yet'}
              </div>
              {waiting && !loading && userId && (
                <button onClick={() => { setLoading(true); loadDashboardData(userId); }} className="gd-slant" style={{
                  width: '100%', border: 'none', minHeight: 58, marginTop: 14, letterSpacing: '0.04em', textTransform: 'uppercase',
                  background: 'var(--grad)', color: 'var(--on-accent)', fontSize: 17, fontWeight: 700, cursor: 'pointer',
                }}>Try again</button>
              )}
              {needsPlan && (
                <button onClick={() => router.push('/plan?edit=1')} className="gd-slant" style={{
                  width: '100%', border: 'none', minHeight: 58, marginTop: 14, letterSpacing: '0.04em', textTransform: 'uppercase',
                  background: 'var(--grad)', color: 'var(--on-accent)', fontSize: 17, fontWeight: 700, cursor: 'pointer',
                }}>Make my plan</button>
              )}
            </div>
          )}
        </div>
        </Reveal>

        {/* ── GYM DADDY: day review (evening, or yesterday's next morning) ── */}
        {review && (
          <DayReviewCard review={review} isToday={review.date === todayStr}
            verdict={cachedVerdict || review.verdict} onDismiss={dismissReview} style={{ marginBottom: 14 }} />
        )}
        {/* ── GYM DADDY: readiness + goals, right under today's session so it is
            seen without scrolling. Shows a holding card while Home loads and a
            retry if the API didn't answer, instead of silently vanishing. ── */}
        {!gd && (
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 26, padding: 18, marginBottom: 14 }}>
            <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>Gym Daddy</p>
            <p style={{ margin: '6px 0 0', fontSize: 15, fontWeight: 600, color: 'var(--ink-2)' }}>
              {loading ? 'Reading your training…' : 'Couldn\u2019t reach your data just now.'}
            </p>
            {!loading && userId && (
              <button onClick={() => { setLoading(true); loadDashboardData(userId); }}
                style={{ ...chipStyle(true), minHeight: 44, padding: '0 18px', fontSize: 14, marginTop: 12 }}>Try again</button>
            )}
          </div>
        )}
        {gd && (
          <Reveal delay={180}>
            <GymDaddyCard ready={gd.ready} headline={gd.ready.advice}
              detail={gd.ready.why.length ? `Why: ${gd.ready.why.join(', ').toLowerCase()}.` : ''}
              goals={gd.goals} style={{ marginBottom: 14 }}>
              <div>
                <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 600, color: 'var(--ink-2)' }}>How sore are you today?</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                  {SORENESS.map(([k, label]) => (
                    <button key={k} onClick={() => checkIn(k)} aria-pressed={sore === k}
                      style={{ ...chipStyle(sore === k), minHeight: 44, padding: '0 8px', fontSize: 14 }}>{label}</button>
                  ))}
                </div>
                {soreError && <p role="alert" style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--red-ink)' }}>{soreError}</p>}
              </div>
            </GymDaddyCard>
          </Reveal>
        )}

        {/* ── WEEK STRIP ── trained = filled white, today = white outline. No ember. */}
        {weekDays.length > 0 && (
          <Reveal>
          <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
            {weekDays.map((d, i) => (
              <button key={i} onClick={() => router.push('/history?date=' + d.iso)} style={{
                flex: 1, textAlign: 'center', padding: '10px 0', borderRadius: 14, cursor: 'pointer',
                background: d.trained ? 'var(--accent)' : 'var(--card)',
                border: d.isToday ? '2px solid var(--accent)' : `2px solid ${d.trained ? 'var(--accent)' : 'transparent'}`,
              }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: d.trained ? 'var(--on-accent)' : 'var(--ink-3)' }}>{d.label}</div>
                <div style={{ fontSize: 14, fontWeight: 800, marginTop: 2, color: d.trained ? 'var(--on-accent)' : 'var(--ink)' }}>{d.dayNum}</div>
              </button>
            ))}
          </div>
          </Reveal>
        )}

        {/* ── THIS WEEK ── */}
        <Reveal delay={100}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '0 4px 9px' }}>
          <p style={eyebrow}>This week</p>
          <button onClick={() => router.push('/history')} style={{ background: 'none', border: 'none', color: 'var(--accent-strong)', fontSize: 12, fontWeight: 700, cursor: 'pointer', minHeight: 44, minWidth: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', margin: '-12px -8px', padding: '0 8px' }}>
            View all ›
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 14 }}>
          <Stat value={weekStats.sessions !== null ? <CountUp value={weekStats.sessions} /> : '—'} label="sessions" />
          <Stat value={weekStats.kgLifted !== null ? <CountUp value={weekStats.kgLifted} format="k" /> : '—'} label="kg lifted" />
          <Stat value={weekStats.streak !== null ? <CountUp value={weekStats.streak} /> : '—'} label="day streak" />
        </div>
        </Reveal>

        <Reveal delay={140}>
        <button onClick={() => router.push('/nutrition')} style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer', textAlign: 'left' }}>
          <div style={{ width: 46, height: 46, borderRadius: 14, background: 'var(--accent-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{Icon.bowl()}</div>
          <div style={{ flex: 1 }}>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Fuel</p>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-2)' }}>Log meals and macros</p>
          </div>
          <span style={{ color: 'var(--ink-3)', fontSize: 18 }}>›</span>
        </button>
        </Reveal>

        {/* ── AI COACH ── */}
        <Reveal delay={220}>
        <div style={{ background: `linear-gradient(135deg, var(--ai-card-1), var(--ai-card-2))`, borderRadius: 26, padding: 18, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            {Icon.sparkle()}
            <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--on-dark)' }}>AI Coach</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--on-dark-2)', background: 'var(--on-dark-soft)', borderRadius: 6, padding: '2px 7px', letterSpacing: '0.06em' }}>BETA</span>
          </div>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: 'var(--on-dark)', minHeight: 22 }}>
            {coachLoading
              ? 'Thinking…'
              : <TypeText key={coachNote || 'idle'} text={coachNote || 'Ready to optimise your performance? Start a session and I will track your progress.'} />}
          </p>
          {coachNote && !askedWhy && (
            <button onClick={handleAskWhy} style={{
              marginTop: 10, background: 'var(--on-dark-soft)', border: 'none', color: 'var(--on-dark-2)',
              borderRadius: 10, padding: '7px 13px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
            }}>
              Ask why →
            </button>
          )}
        </div>
        </Reveal>

        {/* ── LEVEL / XP ── */}
        {levelInfo && (
          <Reveal delay={260}>
          <div style={{ ...card, padding: '14px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 9 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <div style={{ width: 34, height: 34, borderRadius: 11, background: 'var(--accent-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{Icon.bolt()}</div>
                <div>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Level {levelInfo.level} · {levelInfo.title}</p>
                  <p style={{ margin: 0, fontSize: 11, color: 'var(--ink-3)' }}>{levelInfo.xpToNext} XP to Level {levelInfo.level + 1}</p>
                </div>
              </div>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: 'var(--accent-strong)' }}>{levelInfo.totalXp.toLocaleString()} XP</p>
            </div>
            <div style={{ height: 9, background: 'var(--soft)', borderRadius: 999, overflow: 'hidden' }}>
              <div className="gd-shimbar" style={{
                height: '100%', borderRadius: 999,
                background: 'var(--accent)',
                width: xpAnimated ? `${levelInfo.pct}%` : 0,
                transition: 'width 1.4s cubic-bezier(0.22, 1, 0.36, 1)',
              }} />
            </div>
          </div>
          </Reveal>
        )}


        <Reveal delay={300}>
        <div style={{ marginBottom: 14 }}><QuoteCard mode="random" /></div>
        </Reveal>

      </div>

      <BottomNav />
    </div>
  );
}

const chip = {
  fontSize: 12, fontWeight: 600, padding: '6px 11px', borderRadius: 999,
  background: 'var(--soft)', color: 'var(--ink-2)',
};

function Stat({ value, label, color, suffix }) {
  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 18,
      padding: '16px 8px', textAlign: 'center', boxShadow: 'var(--shadow-card)',
    }}>
      <p className="gd-disp" style={{ margin: 0, fontSize: 24, fontWeight: 700, color: color || 'var(--ink)' }}>
        {value}{suffix && <span style={{ fontSize: 16 }}>{suffix}</span>}
      </p>
      <p style={{ margin: '5px 0 0', fontSize: 11, color: 'var(--ink-3)', fontWeight: 700, letterSpacing: '0.09em', textTransform: 'uppercase' }}>{label}</p>
    </div>
  );
}
