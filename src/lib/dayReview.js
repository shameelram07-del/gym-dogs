// Gym Daddy's review of one day (Dec 2026): gym, run, food, soreness and
// what's on tomorrow, plus a score out of 10. Pure: no React, no fetch, the
// date passed in. Home draws it (components/DayReviewCard.js) and asks the AI
// coach for one line of verdict from `facts`.

import { trainingLogs, isRunLog, gymSkippedOn, runStateOn, sorenessOn } from '@/lib/runs';
import { rolledWeek, planBase } from '@/lib/weekPlan';
import { isLogged, setVolume, setTopKg } from '@/lib/sets';
import { summariseDay, DEFAULT_TARGETS } from '@/lib/nutrition';

const parseSets = (l) => { try { return JSON.parse(l.sets_data || '[]') || []; } catch (e) { return []; } };
const topKg = (sets, name) => sets.filter(isLogged).reduce((m, s) => Math.max(m, setTopKg(s, name)), 0);
const repsAt = (sets, kg) => {
  const s = sets.find((x) => isLogged(x) && (Number(x.kg) === kg || Number(x.kgR) === kg)) || {};
  return Number(s.kg) === kg ? s.reps : s.repsR;
};
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const WEEKDAY = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('en-NZ', { weekday: 'long' });

/** The rolled week's entry for a date, as the plan saw it on `asOf`. */
function rolledDay(userId, logs, date, asOf) {
  return rolledWeek(logs, asOf, planBase(userId, logs, asOf)).find((d) => d.date === date) || { rest: true };
}

/**
 * @param {object}   a
 * @param {string}   a.userId      whose plan to compare with
 * @param {string}   a.date        the day reviewed (YYYY-MM-DD)
 * @param {object[]} a.logs        every gymLogs entry (runs, skips, check-ins included)
 * @param {object[]} [a.nutritionLog] profile.nutritionLog rows { date, kcal, p }
 * @param {object}   [a.nutrition] profile.nutrition (today's items and targets)
 */
export function dayReview({ userId, date, logs, nutritionLog = [], nutrition = null }) {
  const all = Array.isArray(logs) ? logs : [];
  const gymLogs = trainingLogs(all).filter((l) => !isRunLog(l));
  const todays = gymLogs.filter((l) => l.date === date);
  // The day as the plan had it once the day was over: rest, or a session.
  const planned = rolledDay(userId, all, date, date);
  const rest = planned.rest && !todays.length;

  // ── Gym ──
  const gym = { status: rest ? 'rest' : 'missed', name: planned.name || null, exercises: 0, sets: 0, kg: 0, best: null };
  if (todays.length) {
    gym.status = 'done';
    gym.name = (todays.find((l) => l.planName) || {}).planName?.replace(/ Day$/, '') || gym.name;
    gym.exercises = new Set(todays.map((l) => l.exName)).size;
    for (const l of todays) {
      const sets = parseSets(l).filter(isLogged);
      gym.sets += sets.length;
      gym.kg += sets.reduce((a, s) => a + setVolume(s, l.exName), 0);
      const kg = topKg(sets, l.exName);
      if (!kg) continue;
      const prev = gymLogs.filter((x) => x.exName === l.exName && x.date < date).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
      const prevKg = prev ? topKg(parseSets(prev), l.exName) : 0;
      const cand = { name: l.exName, kg, reps: repsAt(sets, kg), delta: prevKg ? kg - prevKg : null };
      const score = (c) => (c.delta || 0) * 1000 + c.kg;
      if (!gym.best || score(cand) > score(gym.best)) gym.best = cand;
    }
    gym.kg = Math.round(gym.kg);
  } else if (!rest && gymSkippedOn(all, date)) gym.status = 'skipped';

  // ── Run (planned on training days only) ──
  const runPlanned = (iso) => !!planBase(userId, all, iso).find((d) => d.date === iso)?.run;
  const rs = runStateOn(all, date);
  const run = rs?.run ? { status: 'done', km: rs.run.km, secs: rs.run.secs || null }
    : rs?.skipped ? { status: 'skipped' } : { status: runPlanned(date) ? 'none' : 'rest' }; // runs are Mon-Fri only

  // ── Food ──
  const t = (nutrition && nutrition.targets) || DEFAULT_TARGETS;
  const row = nutrition && nutrition.date === date ? summariseDay(nutrition.items || [], date)
    : (Array.isArray(nutritionLog) ? nutritionLog : []).find((r) => r.date === date);
  const food = row && row.kcal > 0 ? { kcal: row.kcal, p: row.p, targetKcal: t.calories, targetP: t.protein } : null;

  // ── Score out of 10: training 5, run 2, food 3 ──
  let score = gym.status === 'done' || gym.status === 'rest' ? 5 : gym.status === 'skipped' ? 2 : 0;
  score += run.status === 'done' || run.status === 'rest' ? 2 : 0;
  if (food) {
    const pr = food.p / food.targetP;
    score += pr >= 0.9 ? 2 : pr >= 0.7 ? 1 : 0;
    score += Math.abs(food.kcal - food.targetKcal) / food.targetKcal <= 0.1 ? 1 : 0;
  }

  // ── Tomorrow, with today's outcome already counted ──
  const tmr = addDays(date, 1);
  const next = rolledDay(userId, all, tmr, tmr);
  const tomorrow = { day: WEEKDAY(tmr), rest: !!next.rest, name: next.name || null, movedFrom: next.movedFrom || null, run: runPlanned(tmr) ? next.run || null : null }; // no runs at weekends

  const sore = sorenessOn(all, date);
  const facts = [
    `Gym: ${gym.status === 'done' ? `${gym.name || 'session'} done, ${gym.exercises} exercises, ${gym.sets} sets, ${gym.kg} kg total${gym.best ? `, best ${gym.best.name} ${gym.best.kg} kg x ${gym.best.reps}${gym.best.delta > 0 ? ` (up ${gym.best.delta} kg on last time)` : ''}` : ''}` : gym.status === 'rest' ? 'rest day' : `${gym.name || 'session'} ${gym.status}`}.`,
    `Run: ${run.status === 'done' ? `${run.km} km` : run.status === 'rest' ? 'rest day' : run.status === 'skipped' ? 'skipped' : 'not logged'}.`,
    `Food: ${food ? `${food.kcal} of ${food.targetKcal} kcal, protein ${food.p} of ${food.targetP} g` : 'not logged'}.`,
    sore ? `Soreness this morning: ${sore}.` : '',
    `Tomorrow: ${tomorrow.rest ? 'rest' : `${tomorrow.name}${tomorrow.movedFrom ? ` (moved from ${tomorrow.movedFrom})` : ''}`}.`,
    `Day score ${score}/10.`,
  ].filter(Boolean).join(' ');

  return { date, gym, run, food, sore, score, tomorrow, facts, verdict: fallbackVerdict({ gym, run, food, tomorrow }) };
}

/** A plain-words verdict for when the AI coach is unavailable. */
function fallbackVerdict({ gym, run, food, tomorrow }) {
  const bits = [];
  if (gym.status === 'done') bits.push(gym.best && gym.best.delta > 0 ? `${gym.name || 'Session'} done and ${gym.best.name} went up ${gym.best.delta} kg.` : `${gym.name || 'Session'} done.`);
  else if (gym.status === 'missed') bits.push(`${gym.name || 'The session'} didn\u2019t happen, ${tomorrow.name === gym.name ? 'so it moves to tomorrow' : 'and that\u2019s fine, go again next session'}.`);
  else if (gym.status === 'skipped') bits.push('Gym skipped. Fine, one day off.');
  else bits.push('Rest day. Recovery is part of the plan.');
  if (food && food.p < food.targetP * 0.9) bits.push(`Protein came up short at ${food.p} g.`);
  else if (food) bits.push('Food on target.');
  else bits.push('No food logged, so I can\u2019t judge the eating.');
  if (run.status === 'none' && tomorrow.run) bits.push('Get the run in tomorrow.');
  if (!tomorrow.rest && tomorrow.name) bits.push(`Next up: ${tomorrow.name}.`);
  return bits.join(' ');
}
