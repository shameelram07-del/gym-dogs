// A week plan someone makes for themselves (28 Dec 2026), for people who don't
// follow Shameel's built-in one. Stored as special gym logs under their own id,
// like runs and skips, so no backend change is needed:
//   planId 'myplan'   the week: { days: { 1: { name, from, exercises } } }, 1 = Mon, 0 = Sun
//   planId 'session'  the session they started. Shameel's go to workoutPlans, where
//                     a published session reaches everyone; these never do.
// Every save carries its time, `at`, and the newest one wins.

import { exerciseLibrary, muscleGroups } from '@/lib/exercises';
import { todayISO, toLocalISO } from '@/lib/day';
import { readLogs, MYPLAN_PLAN_ID, SESSION_PLAN_ID, firstSet, latestBy, postLog } from '@/lib/runs';

const API = 'https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api/gymLogs';
const KEY = process.env.NEXT_PUBLIC_API_KEY;
const LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Weekday numbers in the order the week is shown. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const LIBRARY = new Map(muscleGroups.flatMap((g) => (exerciseLibrary[g] || []).map((e) => [e.name, { ...e, muscleGroup: g }])));

// Only name, sets and reps are stored; the rest comes from the library.
const slim = (list) => (list || []).map((e) => ({ name: e.name, sets: e.sets, reps: e.reps }));
const fill = (list) => (Array.isArray(list) ? list : []).map((e) => {
  const lib = LIBRARY.get(e.name) || {};
  return { muscleGroup: lib.muscleGroup || '', name: e.name, equipment: lib.equipment || '', cue: lib.cue || '', sets: Math.max(1, Number(e.sets) || 3), reps: String(e.reps || lib.defaultReps || '10') };
});

const newest = (logs, planId) => latestBy((Array.isArray(logs) ? logs : []).filter((l) => l && l.planId === planId));

/** The saved week: { days, at }, or null if they haven't made one. */
export function myPlanFrom(logs) {
  const s = firstSet(newest(logs, MYPLAN_PLAN_ID) || {});
  return s.days && typeof s.days === 'object' ? { days: s.days, at: s.at || 1 } : null;
}

const title = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const focusOf = (exercises) => [...new Set(exercises.map((e) => e.muscleGroup).filter(Boolean))].slice(0, 3).map((g, i) => (i ? g.toLowerCase() : title(g))).join(', ');

/** Their Monday-first week in the shape rolledWeek expects. */
export function myWeekDays(logs, today = todayISO()) {
  const plan = myPlanFrom(logs);
  const monday = new Date(today + 'T12:00:00');
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const week = WEEK_ORDER.map((dow, i) => {
    const d = new Date(monday); d.setDate(monday.getDate() + i);
    const at = { date: toLocalISO(d), day: LABELS[dow], dayNum: d.getDate() };
    const s = plan?.days[dow];
    // `from` is the day the session was added: a plan made on Wednesday must not
    // call Monday missed.
    if (!s || !s.exercises?.length || (s.from && at.date < s.from)) return { ...at, rest: true };
    const exercises = fill(s.exercises);
    return { ...at, rest: false, name: s.name, focus: focusOf(exercises), exercises, planAt: plan.at };
  });
  week.custom = true;
  week.saved = !!plan;
  return week;
}

/** Save the week. `before` is the plan it replaces, so existing days keep their start date. */
export function saveMyPlan(userId, days, before) {
  const today = todayISO();
  const out = {};
  for (const dow of WEEK_ORDER) {
    const d = days[dow];
    if (!d || !d.exercises.length) continue;
    const old = before?.days[dow];
    out[dow] = { name: d.name.trim().replace(/\s+day$/i, '') || 'Workout', from: old?.exercises?.length ? old.from || null : today, exercises: slim(d.exercises) };
  }
  return postLog({
    userId, planId: MYPLAN_PLAN_ID, planName: 'My plan', date: today, exIdx: 903, exName: 'My plan',
    sets_data: JSON.stringify([{ days: out, at: Date.now() }]),
  });
}

/** Remember the session they started, for Train to open. */
export function saveSession(userId, plan) {
  return postLog({
    userId, planId: SESSION_PLAN_ID, planName: 'Started session', date: plan.date, exIdx: 904, exName: 'Started session',
    sets_data: JSON.stringify([{ plan: { ...plan, exercises: slim(plan.exercises) }, at: Date.now() }]),
  });
}

/** The last session they started, or null. */
export function sessionFromLogs(logs) {
  const p = firstSet(newest(logs, SESSION_PLAN_ID) || {}).plan;
  return p && Array.isArray(p.exercises) ? { ...p, exercises: fill(p.exercises) } : null;
}

/** For Train: the started session, answered like the workoutPlans endpoint (404 = none). */
export async function fetchSession(userId) {
  const res = await fetch(`${API}?userId=${userId}`, { headers: { 'x-functions-key': KEY || '' } });
  if (!res.ok) return { ok: false, status: res.status === 404 ? 404 : res.status };
  const plan = sessionFromLogs(readLogs(await res.json()));
  return plan ? { ok: true, status: 200, json: async () => plan } : { ok: false, status: 404 };
}
