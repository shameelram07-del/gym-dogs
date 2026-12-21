// Shameel's 5-day plan (Dec 2026): a morning 3 km run every weekday, then the
// gym. Plan shows it, and Start publishes the day's session through the normal
// workoutPlans endpoint, so Train, History and Progress track it like any other.
//
// Exercises are looked up in the library so equipment, muscle group and form
// cue come from one place. A name the library doesn't have is skipped and
// warned about, never invented.

import { exerciseLibrary, muscleGroups } from '@/lib/exercises';
import { todayISO } from '@/lib/day';

const API = 'https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api';
const PLANS_KEY = process.env.NEXT_PUBLIC_PLANS_API_KEY;

// [name, sets, reps]. Reps are what the plan says; the library's defaults are
// only used when a row leaves them out.
const WEEK = {
  1: { name: 'Push', focus: 'Chest, shoulders, triceps', run: 'Easy pace', rows: [
    ['Plate-Loaded Incline Chest Press', 3, '8-10'], ['Plate-Loaded Seated Chest Press', 3, '10-12'],
    ['Plate-Loaded Shoulder Press', 3, '10'], ['Cable Lateral Raise', 3, '15'],
    ['Cable Pushdown (Rope)', 3, '12'], ['Chest Dip', 2, 'max'],
  ] },
  2: { name: 'Pull', focus: 'Back, biceps', run: 'Easy pace', rows: [
    ['Plate-Loaded Lat Pulldown', 3, '8-10'], ['Plate-Loaded Seated Row', 3, '10'],
    ['Cable Single Arm Row', 3, '12 each'], ['Face Pull (Cable)', 3, '15'],
    ['Dumbbell Hammer Curl', 3, '10'], ['Cable Curl (Rope)', 2, '12'],
  ] },
  3: { name: 'Legs', focus: 'Quads, glutes', run: 'Easy pace', rows: [
    ['Angled Leg Press', 4, '10'], ['Plate-Loaded Hack Squat', 3, '8-10'],
    ['Glute Coaster', 3, '12 each leg'], ['Plate-Loaded Leg Extension', 3, '12-15'],
    ['Standing Calf Raise (Plate Loaded)', 3, '15'],
  ] },
  4: { name: 'Upper', focus: 'Lighter push and pull', run: 'With 4 x 20 s faster bursts', rows: [
    ['Incline Dumbbell Press', 3, '10'], ['Cable Lat Pulldown', 3, '10'], ['Arnold Press', 3, '10'],
    ['Cable Seated Row', 3, '12'], ['Cable Pushdown (Straight Bar)', 2, '12'], ['Cable Curl (Straight Bar)', 2, '12'],
  ] },
  5: { name: 'Hams + Core', focus: 'Hamstrings, glutes, core', run: 'Easy pace', rows: [
    ['Total Glute', 3, '10'], ['Nordic Curl', 3, '4-6'], ['Plate-Loaded Leg Curl', 3, '10-12'],
    ['Vertical Crunch', 3, '12-15'], ['Standing Ab Twist', 3, '12 each side'], ['Plank', 2, '45 sec'],
  ] },
};

// One-off swaps: date -> which weekday's session to do instead (1 = Mon ... 5 = Fri).
// 21 Dec 2026: Pull moved to Monday, Push to Tuesday.
const SWAPS = {
  '2026-12-21': 2,
  '2026-12-22': 1,
};

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function lookup(name) {
  for (const g of muscleGroups) {
    const e = (exerciseLibrary[g] || []).find((x) => x.name === name);
    if (e) return { ...e, muscleGroup: g };
  }
  return null;
}

/** The plan for a JS weekday (0 = Sunday). Weekends are rest. */
export function planForDay(dow) {
  const d = WEEK[dow];
  if (!d) return { rest: true, day: DAY_LABELS[dow] };
  const exercises = d.rows.map(([name, sets, reps]) => {
    const e = lookup(name);
    if (!e) { console.warn('weekPlan: not in the exercise library, skipped:', name); return null; }
    return { muscleGroup: e.muscleGroup, name: e.name, equipment: e.equipment, sets, reps: reps || e.defaultReps, cue: e.cue };
  }).filter(Boolean);
  return { rest: false, day: DAY_LABELS[dow], name: d.name, focus: d.focus, run: d.run, exercises };
}

/** The plan for a calendar date (YYYY-MM-DD), with any one-off swap applied. */
export function planForDate(iso) {
  const dow = new Date(iso + 'T12:00:00').getDay();
  const swap = SWAPS[iso];
  if (!swap) return planForDay(dow);
  return { ...planForDay(swap), day: DAY_LABELS[dow], swapped: true };
}

/**
 * A session published earlier from the week plan that no longer matches the
 * day's plan (the day was swapped after Start was pressed). Treat it as stale.
 */
export function isStaleWeekPublish(plan, iso) {
  if (!plan || !String(plan.id || '').startsWith('week-')) return false;
  const p = planForDate(iso);
  return p.rest || plan.name !== `${p.name} Day`;
}

/** Monday-first week of plan days with their ISO dates. */
export function weekDays(today = new Date()) {
  const monday = new Date(today); monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday); d.setDate(monday.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { ...planForDate(iso), date: iso, dayNum: d.getDate() };
  });
}

/** Publish today's planned session so Train picks it up. Returns the plan. */
export async function publishToday(userId) {
  const p = planForDate(todayISO());
  if (p.rest) throw new Error('Today is a rest day in the plan');
  const now = new Date();
  const plan = {
    id: `week-${todayISO()}`, name: `${p.name} Day`, tag: 'STRENGTH', focus: p.focus, date: todayISO(),
    notes: `From your 5-day plan. Morning run first: 3 km, ${p.run.toLowerCase()}.`,
    exercises: p.exercises, isActive: true, assignedTo: [], coachId: userId, createdAt: now.toISOString(),
  };
  const res = await fetch(`${API}/workoutPlans`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-functions-key': PLANS_KEY || '' },
    body: JSON.stringify(plan),
  });
  if (!res.ok) throw new Error(`Could not publish today's session (${res.status})`);
  return plan;
}
