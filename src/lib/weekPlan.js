// Shameel's 5-day plan (Dec 2026): a morning 3 km run every weekday, then the
// gym. Plan shows it, and Start publishes the day's session through the normal
// workoutPlans endpoint, so Train, History and Progress track it like any other.
//
// Exercises are looked up in the library so equipment, muscle group and form
// cue come from one place. A name the library doesn't have is skipped and
// warned about, never invented.

import { exerciseLibrary, muscleGroups } from '@/lib/exercises';
import { todayISO, toLocalISO } from '@/lib/day';
import { trainingLogs, isRunLog, gymSkippedOn } from '@/lib/runs';
import { hasBuiltInPlan } from '@/lib/people';
import { myWeekDays, saveSession } from '@/lib/myPlan';

const API = 'https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api';
const PLANS_KEY = process.env.NEXT_PUBLIC_PLANS_API_KEY;

// Each row is a SLOT: [options, sets, reps]. The day keeps its focus, but the
// exercise in each slot rotates through a 3-week cycle (A, B, C, then A again),
// so the week isn't the same every time AND each lift comes back every third
// week, which is what lets Gym Daddy say "vs last time". An option can be a
// name, or [name, reps] when it needs different reps from the slot default.
// Week A (from 21 Dec 2026) is the original plan, so nothing already logged moves.
//
// 28 Dec 2026: week C's Legs and Hams + Core were nearly week A again; now they differ.
// Only two back-safe calf raises and leg curls exist, so those change reps instead.
//
// BACK-SAFE (Shameel: L4/L5 disc problems). No deadlifts or RDLs, no bar or pads
// on the shoulders (squats, standing calf raise), no loaded spinal bending or
// twisting (crunch machines, ab twist, woodchop, side bend, ab wheel, back
// extension). Core is "hold still" work: planks, dead bug, bird dog, Pallof press.
// Keep it that way when editing this plan.
//
// 23 Dec 2026 physique check: upper chest and shoulder width lag, so incline
// work is 4 sets on Push and Upper (Upper is always an incline now) and Upper
// gets 2 extra lateral-raise sets: 10 lateral sets and 8 incline sets a week.
const WEEK = {
  1: { name: 'Push', focus: 'Chest, shoulders, triceps', run: 'Easy pace', rows: [
    [['Plate-Loaded Incline Chest Press', 'Incline Dumbbell Press', 'Incline Barbell Bench Press'], 4, '8-10'],
    [['Plate-Loaded Seated Chest Press', 'Flat Dumbbell Press', 'Plate-Loaded Decline Chest Press'], 3, '10-12'],
    [['Plate-Loaded Shoulder Press', 'Dumbbell Overhead Press', 'Arnold Press'], 3, '10'],
    [['Cable Lateral Raise', 'Machine Lateral Raise', 'Dumbbell Lateral Raise'], 4, '15'],
    [['Cable Pushdown (Rope)', 'Triceps Press Machine', 'Cable Overhead Tricep Extension'], 3, '12'],
    [[['Chest Dip', 'max'], 'Cable Fly (High to Low)', 'Cable Fly (Low to High)'], 2, '12-15'],
  ] },
  2: { name: 'Pull', focus: 'Back, biceps, rear shoulders', run: 'Easy pace', rows: [
    [['Plate-Loaded Lat Pulldown', 'Cable Lat Pulldown', 'Plate-Loaded High Row'], 3, '8-10'],
    [['Plate-Loaded Seated Row', 'Plate-Loaded Chest-Supported Row', 'Plate-Loaded Low Row'], 3, '10'],
    [['Cable Single Arm Row', 'Dumbbell Single Arm Row', ['Cable Straight Arm Pulldown', '12']], 3, '12 each'],
    [['Face Pull (Cable)', 'Rear Delt Fly (Cable)', 'Rear Delt Fly (Dumbbell)'], 3, '15'],
    [['Dumbbell Hammer Curl', 'Plate-Loaded Preacher Curl', 'Dumbbell Incline Curl'], 3, '10'],
    [['Cable Curl (Rope)', 'Cable Curl (Straight Bar)', 'Concentration Curl'], 2, '12'],
    [['Dumbbell Lateral Raise', 'Cable Lateral Raise', 'Machine Lateral Raise'], 2, '15'],
  ] },
  3: { name: 'Legs', focus: 'Quads, glutes', run: 'Easy pace', rows: [
    [['Angled Leg Press', 'Belt Squat', ['Bulgarian Split Squat', '10 each leg']], 4, '10'],
    [['Belt Squat', ['Bulgarian Split Squat', '10 each leg'], ['Angled Leg Press', '12-15']], 3, '10'],
    [['Glute Coaster', ['Plate-Loaded Glute Drive', '10'], ['Total Glute', '10-12']], 3, '12 each leg'],
    [['Plate-Loaded Leg Extension', 'Plate-Loaded Leg Extension', 'Machine Leg Extension'], 3, '12-15'],
    [['Machine Hip Abduction', ['Cable Kickback', '12 each leg'], 'Machine Hip Adduction'], 3, '15'],
    [['Seated Calf Raise (Machine)', 'Calf Raise on Leg Press', ['Seated Calf Raise (Machine)', '10-12']], 3, '15'],
  ] },
  4: { name: 'Upper', focus: 'Lighter push and pull', run: 'With 4 x 20 s faster bursts', rows: [
    [['Incline Dumbbell Press', 'Plate-Loaded Incline Chest Press', 'Incline Barbell Bench Press'], 4, '10'],
    [['Cable Lat Pulldown', 'Plate-Loaded High Row', 'Cable Lat Pull-Around'], 3, '10'],
    [['Arnold Press', 'Dumbbell Overhead Press', 'Plate-Loaded Shoulder Press'], 3, '10'],
    [['Cable Seated Row', ['Cable Single Arm Row', '12 each'], 'Plate-Loaded Chest-Supported Row'], 3, '12'],
    [['Cable Pushdown (Straight Bar)', 'Dumbbell Overhead Extension', 'Triceps Press Machine'], 2, '12'],
    [['Cable Curl (Straight Bar)', 'Dumbbell Curl', 'Cable Single Arm Curl'], 2, '12'],
    [['Machine Lateral Raise', 'Cable Lateral Raise', 'Dumbbell Lateral Raise'], 2, '15'],
  ] },
  5: { name: 'Hams + Core', focus: 'Hamstrings, glutes, back-safe core', run: 'Easy pace', rows: [
    [['Total Glute', ['Plate-Loaded Glute Drive', '10'], ['Glute Coaster', '12 each leg']], 3, '10'],
    [[['Nordic Curl', '4-6'], ['Machine Hip Abduction', '15'], ['Cable Kickback', '12 each leg']], 3, '10'],
    [['Plate-Loaded Leg Curl', 'Seated Leg Curl (Machine)', ['Plate-Loaded Leg Curl', '12-15']], 3, '10-12'],
    [[['Plank', '45 sec'], ['Dead Bug', '8 each side'], ['Bird Dog', '8 each side']], 3, '45 sec'],
    [['Pallof Press (Cable)', ['Bird Dog', '8 each side'], 'Pallof Press (Cable)'], 3, '10 each side'],
    [['Side Plank', 'Side Plank', ['Plank', '60 sec']], 2, '30 sec each side'],
    [['Machine Lateral Raise', 'Dumbbell Lateral Raise', 'Cable Lateral Raise'], 2, '15'],
  ] },
};

// Week A starts Monday 21 Dec 2026; B the week after, then C, then A again.
const ROTATION_START = '2026-12-21';
export const ROTATION_NAMES = ['A', 'B', 'C'];
/** 0, 1 or 2: which week of the rotation a date (YYYY-MM-DD) falls in. */
export function rotationFor(iso) {
  const mondayOf = (x) => { const d = new Date(x + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
  const weeks = Math.round((mondayOf(iso) - mondayOf(ROTATION_START)) / (7 * 86400000));
  return weeks <= 0 ? 0 : weeks % 3; // before the rotation began: the original plan (A)
}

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

/** The plan for a JS weekday (0 = Sunday) in rotation week `rot`. Weekends are rest. */
export function planForDay(dow, rot = 0) {
  const d = WEEK[dow];
  if (!d) return { rest: true, day: DAY_LABELS[dow] };
  const exercises = d.rows.map(([options, sets, slotReps]) => {
    const pick = options[rot % options.length];
    const [name, reps] = Array.isArray(pick) ? pick : [pick, slotReps];
    const e = lookup(name);
    if (!e) { console.warn('weekPlan: not in the exercise library, skipped:', name); return null; }
    return { muscleGroup: e.muscleGroup, name: e.name, equipment: e.equipment, sets, reps: reps || e.defaultReps, cue: e.cue };
  }).filter(Boolean);
  return { rest: false, day: DAY_LABELS[dow], name: d.name, focus: d.focus, run: d.run, exercises, rotation: ROTATION_NAMES[rot % 3] };
}

/** The plan for a calendar date (YYYY-MM-DD), with any one-off swap applied. */
export function planForDate(iso) {
  const dow = new Date(iso + 'T12:00:00').getDay();
  const rot = rotationFor(iso);
  const swap = SWAPS[iso];
  if (!swap) return planForDay(dow, rot);
  return { ...planForDay(swap, rot), day: DAY_LABELS[dow], swapped: true };
}

/** A later session the person picked to do today instead (Plan, "Do Legs today"). */
// Read from the notes as well as the id, in case the server gives the session its own id.
const SWAP_NOTE = 'Picked for today in place of the planned session.';
export const isSwap = (plan) => /^week-.*-swap$/.test(String(plan?.id || '')) || String(plan?.notes || '').startsWith(SWAP_NOTE);
const isWeekSession = (plan) => String(plan?.id || '').startsWith('week-') || /^From your (5-day )?plan\./.test(String(plan?.notes || '')) || isSwap(plan);

/**
 * A session published earlier from the week plan that no longer matches the
 * day's plan (the day was swapped after Start was pressed). Treat it as stale.
 */
export function isStaleWeekPublish(plan, iso, expected) {
  if (!plan || !isWeekSession(plan)) return false;
  const p = expected || planForDate(iso);
  // Their own plan was edited after Start, before anything was logged.
  if (p.planAt && p.status === 'today' && plan.planAt !== p.planAt) return true;
  // Chosen on purpose in place of today's session: keep it.
  if (isSwap(plan)) return false;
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

/**
 * Catch up a missed day: publish that day's session (e.g. Thursday's Upper)
 * for TODAY, so it can be done on a rest day. The id is makeup-<missed date>,
 * not week-..., so isStaleWeekPublish leaves it alone, and Plan uses the id
 * to mark the missed day done. Returns the plan.
 */
export async function publishMakeUp(userId, fromIso, session) {
  const p = session || planForDate(fromIso);
  if (p.rest) throw new Error('That day is a rest day in the plan');
  const today = todayISO();
  const label = new Date(fromIso + 'T12:00:00').toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'short' });
  const plan = {
    id: makeUpId(fromIso), name: `${p.name} Day`, tag: 'STRENGTH', focus: p.focus, date: today, makeUpFor: fromIso,
    notes: `Catching up ${label}'s session from your ${p.planAt ? 'plan' : '5-day plan'}.`,
    exercises: p.exercises, planAt: p.planAt, isActive: true, assignedTo: [], coachId: userId, createdAt: new Date().toISOString(),
  };
  if (!hasBuiltInPlan(userId)) { await saveSession(userId, plan); return plan; }
  const res = await fetch(`${API}/workoutPlans`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-functions-key': PLANS_KEY || '' },
    body: JSON.stringify(plan),
  });
  if (!res.ok) throw new Error(`Could not start that session (${res.status})`);
  return plan;
}
export const makeUpId = (iso) => `makeup-${iso}`;

/**
 * The week with missed days moved along (Dec 2026, Shameel's rule).
 *
 * Every Mon-Fri session is owed until it is done or skipped. Walking the week
 * in order: a day with gym logs completes the session the logs name (planName,
 * or planId makeup-<date>); a skipped day drops the session owed that day
 * ("I'm not doing it"); a past day with neither is MISSED, and its session
 * stays owed. Today and later days take the oldest owed session, so a missed
 * Pull becomes tomorrow's session and everything after slides along a day.
 * Saturday trains only to catch up something still owed; Sunday stays rest.
 * When more is owed than days are left, Hams + Core is dropped first, then
 * Upper, so Push, Pull and Legs are protected. Each week starts fresh on Monday.
 *
 * Back-to-back rule (28 Dec 2026): Upper works the same muscles as Push and
 * Pull, and Legs overlaps Hams + Core, so they never land on consecutive days
 * if another order avoids it. "Yesterday" counts last week too: Upper on Sunday
 * makes Monday Legs, not Push. A normal week is untouched.
 *
 * Pure: give it every gymLogs entry (runs and skips included) and today's date.
 * Returns the 7 days, each with status done | skipped | missed | today |
 * planned | rest, plus movedFrom ('Mon') when a session came from another day,
 * and restsFrom { next: 'Push', after: 'Upper' } when the next session in line
 * was held back because it repeats the muscles trained the day before.
 * The array also carries .dropped: names of sessions that no longer fit.
 */
const DROP_ORDER = [5, 4, 1, 2, 3]; // weekday of the session dropped first ... last
const OVERLAPS = { Push: ['Upper'], Pull: ['Upper'], Upper: ['Push', 'Pull'], Legs: ['Hams + Core'], 'Hams + Core': ['Legs'] };
/** Two sessions too alike for consecutive days (the same one twice counts). */
const clash = (a, b) => a === b || (OVERLAPS[a] || []).includes(b);

// What a day's logs trained, as plan names. A session called something else ("Upper
// Body", "FULL SEND") is named from the exercises that have a set logged.
const SPLIT = { CHEST: 'push', SHOULDERS: 'push', TRICEPS: 'push', BACK: 'pull', BICEPS: 'pull', LEGS: 'legs' };
export function sessionNames(dayLogs) {
  const names = new Set(); const other = [];
  for (const l of dayLogs) {
    const n = String(l.planName || '').trim().replace(/ day$/i, '');
    const known = Object.keys(OVERLAPS).find((k) => k.toLowerCase() === n.toLowerCase());
    if (known) names.add(known); else other.push(l);
  }
  const hits = { push: 0, pull: 0, legs: 0 };
  for (const l of other) {
    let sets = [];
    try { sets = JSON.parse(l.sets_data || '[]') || []; } catch (e) { console.warn('weekPlan: unreadable sets', l.id, e); }
    // Rear-shoulder moves belong with Pull, though the catalogue files them under shoulders.
    const part = /rear delt|face pull/i.test(l.exName || '') ? 'pull' : SPLIT[lookup(l.exName)?.muscleGroup];
    if (part && sets.some((s) => s && (s.done || Number(s.reps) > 0))) hits[part]++;
  }
  // One stray exercise doesn't make a session.
  if (hits.push >= 2 && hits.pull >= 2) names.add('Upper');
  else if (hits.push >= 2) names.add('Push');
  else if (hits.pull >= 2) names.add('Pull');
  if (hits.legs >= 2) names.add('Legs');
  return [...names];
}

/** The order closest to `list` with the fewest clashes, given yesterday's session names. */
function spreadOut(list, yesterday) {
  let best = list; let fewest = Infinity;
  const walk = (picked, left, prev, clashes) => {
    if (clashes >= fewest) return;
    if (!left.length) { best = picked; fewest = clashes; return; }
    left.forEach((s, i) => walk([...picked, s], left.filter((_, j) => j !== i), [s.name], clashes + (prev.some((p) => clash(p, s.name)) ? 1 : 0)));
  };
  walk([], list, yesterday, 0);
  return best;
}
/** The week's plan before anything moves: Shameel's built-in one, or the person's own. */
export function planBase(userId, logs, today = todayISO()) {
  return hasBuiltInPlan(userId) ? weekDays(new Date(today + 'T12:00:00')) : myWeekDays(logs, today);
}

// A week somebody made themselves (base.custom) keeps their order: no swapping
// for back-to-back days, and the latest session is the first dropped.
export function rolledWeek(logs, today = todayISO(), base = weekDays(new Date(today + 'T12:00:00'))) {
  const all = Array.isArray(logs) ? logs : [];
  const gym = trainingLogs(all).filter((l) => !isRunLog(l));
  const dow = (iso) => new Date(iso + 'T12:00:00').getDay();
  const owe = (d) => ({ ...d, from: d.date, fromDay: d.day });
  const queue = [];           // sessions owed so far, oldest first
  const settled = new Set();  // sessions done or skipped before their own day came
  const out = [];
  let sessionsDone = 0;
  let ahead = null;           // from today on: { order, dropped }
  const on = (d, s, status) => (s
    ? { ...s, date: d.date, day: d.day, dayNum: d.dayNum, rest: false, status, movedFrom: s.from !== d.date ? s.fromDay : null }
    : { ...d, rest: true, status: 'rest' });
  const trainedDayBefore = (iso) => {
    const y = new Date(iso + 'T12:00:00'); y.setDate(y.getDate() - 1);
    return sessionNames(gym.filter((l) => l.date === toLocalISO(y)));
  };
  // Everything left to do from day `d`, in the order it should happen.
  const planFrom = (d) => {
    const left = [...queue, ...base.filter((x) => x.date > d.date && !x.rest && !settled.has(x.date)).map(owe)];
    const slots = base.filter((x) => x.date >= d.date && (!x.rest || dow(x.date) === 6)).length;
    const dropped = [];
    for (const w of base.custom ? [0, 6, 5, 4, 3, 2, 1] : DROP_ORDER) {
      if (left.length <= slots) break;
      const i = left.findIndex((s) => dow(s.from) === w);
      if (i >= 0) dropped.push(left.splice(i, 1)[0].name);
    }
    const yesterday = trainedDayBefore(d.date);
    return { order: base.custom ? left : spreadOut(left, yesterday), dropped, yesterday };
  };
  const settle = (s) => {
    const i = queue.findIndex((q) => q.from === s.from);
    if (i >= 0) queue.splice(i, 1); else settled.add(s.from);
  };
  // Which session a day's logs completed: the one they name, else the one the plan showed.
  const takeDone = (d, dayLogs) => {
    const { order } = planFrom(d);
    for (const l of dayLogs) {
      const id = String(l.planId || '');
      const s = id.startsWith('makeup-')
        ? queue.find((q) => q.from === id.slice(7))
        : [...queue, ...order].find((q) => `${q.name} Day` === l.planName);
      if (s) return s;
    }
    return queue.length ? order[0] || null : null;
  };

  for (const d of base) {
    if (!d.rest && !settled.has(d.date)) queue.push(owe(d));
    const dayLogs = gym.filter((l) => l.date === d.date);
    if (dayLogs.length) {
      const s = takeDone(d, dayLogs);
      if (s) settle(s);
      out.push(on(d, s || owe(d), 'done'));
      sessionsDone++;
      // A second make-up on the same day settles its own session too.
      for (const id of new Set(dayLogs.map((l) => String(l.planId || '')))) {
        const qi = id.startsWith('makeup-') ? queue.findIndex((q) => q.from === id.slice(7)) : -1;
        if (qi >= 0) { queue.splice(qi, 1); sessionsDone++; }
      }
      continue;
    }
    if (d.date <= today && !d.rest && gymSkippedOn(all, d.date)) {
      const s = planFrom(d).order[0];
      if (s) settle(s);
      out.push(s ? on(d, s, 'skipped') : on(d, null)); continue;
    }
    if (d.date < today) {
      // Show the day's own session as missed; it stays in the queue, still owed.
      out.push(d.rest || settled.has(d.date) ? on(d, null) : on(d, owe(d), 'missed')); continue;
    }
    // From today on: lay out what is left, one session a day.
    if (!ahead) ahead = planFrom(d);
    const trains = !d.rest || dow(d.date) === 6;
    const s = trains ? ahead.order.shift() : null;
    if (!s) { out.push(on(d, null)); continue; }
    const day = on(d, s, d.date === today ? 'today' : 'planned');
    const next = !base.custom && ahead.order.filter((x) => x.from < s.from).sort((a, b) => (a.from < b.from ? -1 : 1))[0];
    const after = next && ahead.yesterday.find((n) => clash(n, next.name));
    if (after) day.restsFrom = { next: next.name, after };
    ahead.yesterday = [s.name];
    out.push(day);
  }
  // Missed days made up later with "Do this session today" are settled, not missed.
  for (const x of out) if (x.status === 'missed' && gym.some((l) => l.planId === makeUpId(x.date))) x.caughtUp = true;
  out.sessionsDone = sessionsDone;
  out.dropped = ahead ? ahead.dropped : [];
  return out;
}

/** Publish today's planned session so Train picks it up. Returns the plan. */
export async function publishToday(userId, session, { swap = false } = {}) {
  const p = session || planForDate(todayISO());
  if (p.rest) throw new Error('Today is a rest day in the plan');
  const now = new Date();
  const plan = {
    id: `week-${todayISO()}${p.planAt ? `-${p.planAt}` : ''}${swap ? '-swap' : ''}`, name: `${p.name} Day`, tag: 'STRENGTH', focus: p.focus, date: todayISO(),
    notes: swap ? SWAP_NOTE : p.run ? `From your 5-day plan. Morning run first: 3 km, ${p.run.toLowerCase()}.` : 'From your plan.',
    exercises: p.exercises, planAt: p.planAt, isActive: true, assignedTo: [], coachId: userId, createdAt: now.toISOString(),
  };
  if (!hasBuiltInPlan(userId)) { await saveSession(userId, plan); return plan; }
  const res = await fetch(`${API}/workoutPlans`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-functions-key': PLANS_KEY || '' },
    body: JSON.stringify(plan),
  });
  if (!res.ok) throw new Error(`Could not publish today's session (${res.status})`);
  return plan;
}
