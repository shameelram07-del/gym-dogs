// GYM DADDY, live (Dec 2026). Readiness, goal check-ins and the running
// commentary in Train. Pure: no React, no fetch, and the date is passed in, so
// every number here can be worked out in a scratch script.
//
// Readiness is worked out from TRAINING LOAD only (days in a row, sets in the
// last two days, how the last run felt, rest taken). It does not know about
// sleep or heart rate, and the card says so.
//
// Comments are built from the numbers, not an AI call, so they change the
// instant a set is ticked and still work when a network blocks the AI.

import { isRunLog, isSkipLog, isCheckinLog, runFromLog, fmtPace } from '@/lib/runs';
import { weightTrend } from '@/lib/nutrition';
import { trackingOf, isTimed, isLogged, setVolume } from '@/lib/sets';

// ── dates (local, noon-anchored so no time zone can tip a day over) ──
const at = (iso) => new Date(iso + 'T12:00:00');
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (isoDate, n) => { const d = at(isoDate); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((at(b) - at(a)) / 86400000);

const setsOf = (log) => { try { const s = JSON.parse(log.sets_data || '[]'); return Array.isArray(s) ? s : []; } catch (e) { return []; } };
const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const isGym = (l) => l && l.date && !isRunLog(l) && !isSkipLog(l) && !isCheckinLog(l);
const doneSets = (log) => setsOf(log).filter(isLogged).length;
// Epley estimate of a one-rep max: compares 60 kg x 10 against 65 kg x 6 fairly.
const e1rm = (kg, reps) => (kg > 0 && reps > 0 ? kg * (1 + reps / 30) : 0);
const topSet = (sets) => (sets || []).reduce((best, s) => {
  // Either arm can hold the best effort; kg is always per arm.
  for (const [k, r] of [[s?.kg, s?.reps], [s?.kgR, s?.repsR]]) {
    const kg = num(k); const reps = num(r); const e = e1rm(kg, reps);
    if (e > best.e) best = { kg, reps, e };
  }
  return best;
}, { kg: 0, reps: 0, e: 0 });
const kgStr = (n) => `${Math.round(n * 10) / 10} kg`;

// ── READINESS ──────────────────────────────────────────────────────────────

const LABELS = [
  [85, 'Primed', 'Fresh. A good day to add weight.'],
  [70, 'Good to go', 'Train as planned.'],
  [55, 'Go steady', 'Train, but leave a rep or two in the tank.'],
  [0, 'Take it easy', 'Lighter weights today, or swap for a walk.'],
];

/**
 * @param {object[]} logs  gym logs (skips already filtered out, or not; both work)
 * @param {string}   today ISO date
 * @param {{soreness?:'none'|'bit'|'very'|null}} [checkin] this morning's check-in
 * @returns {{score:number,label:string,advice:string,why:string[],soreness:string|null}}
 */
export function readiness(logs, today, checkin = {}) {
  const sore = checkin.soreness || null;
  const r = loadReadiness(logs, today);
  if (!sore) return { ...r, soreness: null };
  let score = r.score;
  const why = [...r.why];
  if (sore === 'bit') { score -= 6; why.push('a bit sore'); }
  if (sore === 'very') { score -= 15; why.push('very sore'); }
  if (sore === 'none') { score += 2; why.push('not sore'); }
  score = Math.max(35, Math.min(98, Math.round(score)));
  const [, label, advice] = LABELS.find(([min]) => score >= min);
  return {
    score, label, why, soreness: sore,
    advice: sore === 'very' ? 'Very sore: keep last week\u2019s weights, leave 2 reps spare, easy run or a walk.' : advice,
  };
}

function loadReadiness(logs, today) {
  const list = (Array.isArray(logs) ? logs : []).filter((l) => l && l.date && !isSkipLog(l) && l.date < today);
  const trainedOn = new Set(list.filter((l) => isGym(l) || runFromLog(l)).map((l) => l.date));
  const why = [];
  let score = 82;

  if (!list.length) {
    return { score: 85, label: 'Primed', advice: 'First week. Learn the machines and find your weights.', why: ['No training logged yet'] };
  }

  // Days in a row trained, ending yesterday.
  let streak = 0;
  for (let d = addDays(today, -1); trainedOn.has(d); d = addDays(d, -1)) streak++;
  if (streak === 0) { score += 8; why.push('Rested yesterday'); }
  else if (streak >= 3) { score -= (streak - 2) * 6; why.push(`${streak} days in a row`); }

  // Gym sets in the last two days.
  const recent = list.filter((l) => isGym(l) && daysBetween(l.date, today) <= 2).reduce((a, l) => a + doneSets(l), 0);
  if (recent > 30) { score -= 10; why.push(`${recent} sets in 2 days`); }
  else if (recent > 18) { score -= 5; why.push(`${recent} sets in 2 days`); }

  // How the last run (within two days) felt.
  const lastRun = list.map(runFromLog).filter(Boolean).filter((r) => daysBetween(r.date, today) <= 2)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (lastRun && lastRun.feel === 'Hard') { score -= 8; why.push('Last run felt hard'); }
  if (lastRun && lastRun.feel === 'Easy') { score += 3; why.push('Last run felt easy'); }

  // A long gap: fresh, but expect to be a bit rusty.
  const lastGym = [...trainedOn].sort().pop();
  const gap = lastGym ? daysBetween(lastGym, today) : 99;
  if (gap >= 4 && gap < 99) why.push(`${gap} days since you trained`);

  score = Math.max(35, Math.min(98, Math.round(score)));
  const [, label, advice] = LABELS.find(([min]) => score >= min);
  return { score, label, advice: gap >= 4 && gap < 99 ? `${advice} Ease in after the break.` : advice, why };
}

// ── GOALS ──────────────────────────────────────────────────────────────────

/** Each lift's best set per session, oldest first: { [exName]: [{date, kg, reps, e}] } */
function liftHistory(logs) {
  const by = {};
  (Array.isArray(logs) ? logs : []).filter(isGym).forEach((l) => {
    const t = topSet(setsOf(l));
    if (!t.e || isTimed(l.exName)) return;
    const k = l.exName;
    by[k] = by[k] || {};
    if (!by[k][l.date] || t.e > by[k][l.date].e) by[k][l.date] = { date: l.date, ...t };
  });
  const out = {};
  Object.keys(by).forEach((k) => { out[k] = Object.values(by[k]).sort((a, b) => (a.date < b.date ? -1 : 1)); });
  return out;
}

/**
 * One line per goal: strength, weight, run.
 * @returns {{key:string,title:string,text:string,tone:'up'|'flat'|'down'|'none'}[]}
 */
export function goalCheck({ logs, weighIns, goalWeight, today, ownPlan = false }) {
  const out = [];

  // Strength: lifts done twice or more, latest session vs the one before.
  const hist = liftHistory(logs);
  const compared = Object.entries(hist).filter(([, h]) => h.length >= 2 && daysBetween(h[h.length - 1].date, today) <= 35);
  if (!compared.length) {
    const any = Object.keys(hist).length;
    out.push({ key: 'strength', title: 'Stronger', tone: 'none', text: any
      ? `${any} lift${any === 1 ? '' : 's'} logged once. Repeat them next week and I can show you going up.`
      : 'No lifts logged yet. Your first session sets the baseline.' });
  } else {
    const ups = compared.filter(([, h]) => h[h.length - 1].e > h[h.length - 2].e * 1.005);
    const best = ups.map(([n, h]) => [n, h[h.length - 1].kg - h[h.length - 2].kg, h[h.length - 1]]).sort((a, b) => b[1] - a[1])[0];
    out.push({ key: 'strength', title: 'Stronger', tone: ups.length ? 'up' : 'flat', text: ups.length
      ? `Up on ${ups.length} of ${compared.length} lifts vs last time.${best && best[1] > 0 ? ` Biggest: ${best[0]} +${kgStr(best[1])}.` : ''}`
      : `Holding steady on ${compared.length} lift${compared.length === 1 ? '' : 's'}. Add 2.5 kg where the last set felt easy.` });
  }

  // Weight: smoothed trend, change over ~7 days, distance to goal.
  const trend = weightTrend(weighIns || []);
  const goal = num(goalWeight);
  if (!trend.length) {
    out.push({ key: 'weight', title: 'Lean out', tone: 'none', text: 'No weigh-ins yet. Log one on Progress and I will track the trend.' });
  } else {
    const now = trend[trend.length - 1];
    const weekAgo = [...trend].reverse().find((p) => daysBetween(p.date, now.date) >= 6);
    const delta = weekAgo ? Math.round((now.trend - weekAgo.trend) * 10) / 10 : null;
    const toGo = goal > 0 ? Math.round((now.trend - goal) * 10) / 10 : null;
    const parts = [`Trend ${kgStr(now.trend)}`];
    if (delta !== null) parts.push(delta < 0 ? `down ${kgStr(-delta)} this week` : delta > 0 ? `up ${kgStr(delta)} this week` : 'flat this week');
    if (toGo !== null) parts.push(toGo > 0 ? `${kgStr(toGo)} to goal` : 'goal reached');
    else parts.push('set a goal weight on Progress');
    out.push({ key: 'weight', title: 'Lean out', tone: delta === null ? 'none' : delta < 0 ? 'up' : delta > 0 ? 'down' : 'flat', text: parts.join(', ') + '.' });
  }

  // Someone on their own plan hasn't said they want to lose weight or run.
  if (ownPlan) {
    const w = out.find((g) => g.key === 'weight');
    if (w) { w.title = 'Weight'; w.tone = 'none'; }
    if (!(Array.isArray(logs) ? logs : []).some((l) => runFromLog(l))) return out;
  }

  // Run: latest pace vs the average of the runs before it.
  const runs = (Array.isArray(logs) ? logs : []).map(runFromLog).filter((r) => r && r.secs)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!runs.length) {
    out.push({ key: 'run', title: 'Fitness', tone: 'none', text: 'No timed runs yet. Log a 3 km time and I will track your pace.' });
  } else {
    const last = runs[runs.length - 1];
    const lastPace = last.secs / last.km;
    const prev = runs.slice(-4, -1);
    if (!prev.length) {
      out.push({ key: 'run', title: 'Fitness', tone: 'none', text: `First timed run: ${fmtPace(last.secs, last.km)} /km. That is your number to beat.` });
    } else {
      const avg = prev.reduce((a, r) => a + r.secs / r.km, 0) / prev.length;
      const diff = Math.round(avg - lastPace);
      out.push({ key: 'run', title: 'Fitness', tone: diff > 2 ? 'up' : diff < -2 ? 'down' : 'flat', text: diff > 2
        ? `Last run ${fmtPace(last.secs, last.km)} /km, ${diff} s faster than your average.`
        : diff < -2 ? `Last run ${fmtPace(last.secs, last.km)} /km, ${-diff} s slower than usual. Easy runs are allowed to be slow.`
          : `Pace steady at ${fmtPace(last.secs, last.km)} /km.` });
    }
  }
  return out;
}

// ── LIVE COMMENT (Train) ───────────────────────────────────────────────────

/**
 * What Gym Daddy says right now. Changes whenever a set is ticked or edited.
 * @param {object}   a
 * @param {object[]} a.exercises   the live session list
 * @param {object}   a.logs        { [idx]: [{kg, reps, done}] }
 * @param {object}   a.lastSession { [exName]: sets[] } from the previous session
 * @param {number}   a.activeIdx   the exercise open on screen
 * @param {{score:number,label:string}|null} a.ready
 * @returns {{headline:string, detail:string}}
 */
export function liveComment({ exercises, logs, lastSession, activeIdx, ready }) {
  const ex = exercises || [];
  const L = logs || {};
  const last = lastSession || {};
  const total = ex.reduce((a, _, i) => a + ((L[i] || []).length), 0);
  const done = ex.reduce((a, _, i) => a + ((L[i] || []).filter((s) => s && s.done).length), 0);
  const volume = ex.reduce((a, e, i) => a + (L[i] || []).filter((s) => s && s.done)
    .reduce((v, s) => v + setVolume(s, e.name), 0), 0);
  const progress = total ? `${done} of ${total} sets` : '';
  const vol = volume > 0 ? ` · ${Math.round(volume).toLocaleString('en-NZ')} kg moved` : '';

  if (!ex.length) return { headline: 'No session loaded.', detail: '' };

  // Everything ticked.
  if (total && done === total) {
    const ups = ex.filter((e, i) => topSet(L[i]).e > topSet(last[e.name]).e * 1.005 && topSet(last[e.name]).e > 0).length;
    return {
      headline: ups ? `All done. Up on ${ups} lift${ups === 1 ? '' : 's'} today.` : 'All done. Every set ticked.',
      detail: `${progress}${vol}. Hit Finish and I will write it up.`,
    };
  }

  const i = Math.min(Math.max(0, activeIdx || 0), ex.length - 1);
  const cur = ex[i];
  const sets = L[i] || [];
  const prev = last[cur.name] || [];
  const ticked = sets.map((s, n) => ({ ...s, n })).filter((s) => s && s.done);

  // Cardio and holds: time against time.
  if (isTimed(cur.name)) {
    const unit = trackingOf(cur.name) === 'mins' ? 'min' : 'sec';
    const best = Math.max(0, ...prev.map((s) => num(s && s.reps)));
    const now = ticked[ticked.length - 1];
    const rest = [progress && `${progress}${vol}.`].filter(Boolean).join('');
    if (!now) {
      return { headline: `Next: ${cur.name}.`, detail: `${best ? `Last time ${best} ${unit}. Match it or go a little longer.` : `Aim for ${cur.reps}. Put in your ${unit === 'min' ? 'minutes' : 'seconds'} when you finish.`} ${rest}`.trim() };
    }
    const t = num(now.reps);
    const more = i + 1 < ex.length && ticked.length === sets.length ? `Next up: ${ex[i + 1].name}. ` : '';
    return {
      headline: !t ? `Ticked. Add your ${unit === 'min' ? 'minutes' : 'seconds'} so I can track it.`
        : best && t > best ? `${t} ${unit} on ${cur.name}, up ${Math.round((t - best) * 10) / 10} on last time.` : `${t} ${unit} on ${cur.name}. Done.`,
      detail: `${more}${rest}`,
    };
  }

  // Nothing ticked yet on this exercise: set the target.
  if (!ticked.length) {
    const t = topSet(prev);
    let headline;
    if (!done && ready) headline = `Readiness ${ready.score}: ${ready.label.toLowerCase()}${ready.soreness === 'very' ? ', and sore' : ''}.`;
    else headline = `Next: ${cur.name}.`;
    const target = t.e
      ? ready && (ready.score < 55 || ready.soreness === 'very')
        ? `Last time ${kgStr(t.kg)} x ${t.reps}. Match it today, no need to beat it.`
        : `Last time ${kgStr(t.kg)} x ${t.reps}. Beat it by one rep or 2.5 kg.`
      : `First time on ${cur.name}. Pick a weight you can do for ${cur.reps || 10} with 2 reps spare.`;
    return { headline, detail: done ? `${target} ${progress}${vol}.` : `${cur.name} first. ${target}` };
  }

  // The latest ticked set on this exercise vs the same set last time.
  const s = ticked[ticked.length - 1];
  // One arm at a time: judge the stronger arm against the stronger arm last time.
  const side = (x) => (x && trackingOf(cur.name) === 'arms' && topSet([x]).e ? topSet([x]) : x);
  const kg = num(side(s).kg); const reps = num(side(s).reps);
  const was = side(prev[s.n] || prev[prev.length - 1]);
  let headline;
  if (!kg && !reps) headline = `Set ${s.n + 1} ticked. Add kg and reps so I can track it.`;
  else if (!was || !(num(was.kg) || num(was.reps))) headline = `${kgStr(kg)} x ${reps} on ${cur.name}. Baseline set.`;
  else {
    const dKg = kg - num(was.kg); const dR = reps - num(was.reps);
    if (dKg > 0) headline = `+${kgStr(dKg)} on ${cur.name} vs last time. That is how strength is built.`;
    else if (dKg === 0 && dR > 0) headline = `+${dR} rep${dR === 1 ? '' : 's'} at ${kgStr(kg)}. Next time, add weight.`;
    else if (dKg === 0 && dR === 0) headline = `Matched last time: ${kgStr(kg)} x ${reps}. One more rep next set.`;
    else headline = ready && ready.score < 70
      ? `Under last time (${kgStr(num(was.kg))} x ${num(was.reps)}). Fine on a ${ready.label.toLowerCase()} day. Keep the form clean.`
      : `Under last time (${kgStr(num(was.kg))} x ${num(was.reps)}). Rest the full 90 s, then go again.`;
  }
  const left = sets.length - ticked.length;
  const next = left > 0 ? `${left} set${left === 1 ? '' : 's'} left on this one.` : i + 1 < ex.length ? `Next up: ${ex[i + 1].name}.` : '';
  return { headline, detail: [next, progress + vol + '.'].filter(Boolean).join(' ') };
}

/** Extra context for the AI note written at Finish. */
export function finishContext({ ready, goals }) {
  return [
    ready ? `Readiness today ${ready.score}/100 (${ready.label}).` : '',
    ...(goals || []).map((g) => `${g.title}: ${g.text}`),
  ].filter(Boolean).join(' ');
}

