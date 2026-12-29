// Morning runs, stored as a special gym log so no backend change is needed:
// planId 'run', exName 'Morning run', one "set" holding km, seconds and feel.
// A run day therefore counts toward the streak and History like any session,
// and adds no lifting volume (no kg x reps).

import { toLocalISO } from '@/lib/day';
import { rememberLog } from '@/lib/logStore';

const API = 'https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api/gymLogs';
const KEY = process.env.NEXT_PUBLIC_API_KEY;
export const RUN_PLAN_ID = 'run';
export const SKIP_PLAN_ID = 'skip';
const RUN_EX_IDX = 900;
const SKIP_EX_IDX = 901;

export const isRunLog = (log) => !!log && (log.planId === RUN_PLAN_ID || log.exName === 'Morning run');
export const isSkipLog = (log) => !!log && log.planId === SKIP_PLAN_ID;
// Morning check-in (soreness), also stored as a gym log so no API change is needed.
export const CHECKIN_PLAN_ID = 'checkin';
const CHECKIN_EX_IDX = 902;
export const SORENESS = [['none', 'None'], ['bit', 'A bit'], ['very', 'Very sore']];
// Also stored as gym logs: someone's own week plan and the session they started
// today (lib/myPlan.js). Neither is training, so trainingLogs drops them too.
export const MYPLAN_PLAN_ID = 'myplan';
export const SESSION_PLAN_ID = 'session';
const isPlanningLog = (log) => !!log && (log.planId === MYPLAN_PLAN_ID || log.planId === SESSION_PLAN_ID);
export const isCheckinLog = (log) => !!log && log.planId === CHECKIN_PLAN_ID;

// A day's run or skip can be saved more than once (logged, then undone, then
// skipped). Whether the server replaces or keeps old entries, the newest one
// wins: each entry carries its own save time, `at`.
export const firstSet = (log) => { try { return JSON.parse(log.sets_data || '[]')[0] || {}; } catch (e) { return {}; } };
export const latestBy = (logs) => logs.reduce((best, l) => (!best || (firstSet(l).at || 0) >= (firstSet(best).at || 0) ? l : best), null);

/** The current run state for a date: { run } | { skipped: true } | null. */
export function runStateOn(logs, date) {
  const l = latestBy(logs.filter((x) => isRunLog(x) && x.date === date));
  if (!l) return null;
  const s = firstSet(l);
  if (s.skipped) return { skipped: true };
  const run = runFromLog(l);
  return run ? { run } : null;
}

/** Whether the gym session was skipped on a date (newest skip entry wins). */
export function gymSkippedOn(logs, date) {
  const l = latestBy(logs.filter((x) => isSkipLog(x) && x.date === date));
  return !!(l && firstSet(l).skipped);
}

/** Today's soreness: 'none' | 'bit' | 'very' | null if not checked in. Newest wins. */
export function sorenessOn(logs, date) {
  const l = latestBy((Array.isArray(logs) ? logs : []).filter((x) => isCheckinLog(x) && x.date === date));
  const v = l ? firstSet(l).soreness : null;
  return SORENESS.some(([k]) => k === v) ? v : null;
}

// The server may send a log's date with a time on it ("2026-12-28T00:00:00").
// Compared as it came, no log matched any day, and Plan said 0 of 5 with a
// finished session on the server (28 Dec 2026). Midnight is a plain calendar
// date; any other time is a moment, so it becomes the local day it fell on.
function dayOf(date) {
  const s = String(date || '');
  if (s.length <= 10) return s;
  if (/^\d{4}-\d\d-\d\d[T ]00:00(:00(\.0+)?)?(Z|[+]00:?00)?$/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : toLocalISO(d);
}

/** What the gymLogs API sent, as a list with plain YYYY-MM-DD dates. Use on every raw reply. */
export const readLogs = (data) => (Array.isArray(data) ? data : []).filter(Boolean).map((l) => (l.date ? { ...l, date: dayOf(l.date) } : l));

/**
 * Only the logs that are real training: drops skip records, and every run
 * entry for a day except its newest, and that one too if it was skipped or
 * undone. Streaks, History, Progress and Profile all count from this.
 */
export function trainingLogs(logs) {
  const list = readLogs(logs);
  const keepRun = new Set();
  const dates = [...new Set(list.filter(isRunLog).map((l) => l.date))];
  for (const d of dates) {
    const l = latestBy(list.filter((x) => isRunLog(x) && x.date === d));
    const s = l ? firstSet(l) : {};
    if (l && !s.skipped && parseFloat(s.km) > 0) keepRun.add(l);
  }
  return list.filter((l) => !isSkipLog(l) && !isCheckinLog(l) && !isPlanningLog(l) && (!isRunLog(l) || keepRun.has(l)));
}

/**
 * Read a run time however it was typed (Postel's law): "16:12", "16.12",
 * "16 12", "1612", "16m12", "16m 12s", or plain minutes "16". Returns seconds,
 * or null if it can't be read.
 */
export function parseRunTime(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return null;
  let m = t.match(/^(\d{1,2})\s*[:.\sm]\s*(\d{1,2})\s*s?$/);
  if (m) return +m[1] * 60 + +m[2] <= 0 || +m[2] >= 60 ? null : +m[1] * 60 + +m[2];
  m = t.match(/^(\d{1,2})(\d{2})$/);
  if (m && +m[2] < 60) return +m[1] * 60 + +m[2];
  m = t.match(/^(\d{1,3})\s*m?$/);
  if (m && +m[1] > 0) return +m[1] * 60;
  return null;
}

export const fmtTime = (secs) => `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`;
export const fmtPace = (secs, km) => (km > 0 ? fmtTime(secs / km) : '–');

/** The run in a gym log, or null. */
export function runFromLog(log) {
  if (!isRunLog(log)) return null;
  try {
    const s = JSON.parse(log.sets_data || '[]')[0] || {};
    const km = parseFloat(s.km); const secs = parseFloat(s.secs);
    if (s.skipped || !(km > 0)) return null;
    return { date: log.date, km, secs: secs > 0 ? secs : null, feel: s.feel || null };
  } catch (e) {
    console.warn('runs: unreadable run log', log.id, e);
    return null;
  }
}

export async function postLog(body) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-functions-key': KEY || '' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Not saved (${res.status})`);
  rememberLog(body);
}

const runBody = (userId, date, set) => ({
  userId, planId: RUN_PLAN_ID, planName: 'Morning run', date, exIdx: RUN_EX_IDX, exName: 'Morning run',
  sets_data: JSON.stringify([{ ...set, at: Date.now() }]),
});

/** Save one run. Throws with a reason if the server refuses. */
export const saveRun = ({ userId, date, km, secs, feel }) => postLog(runBody(userId, date, { km, secs, feel, done: true }));

/** Mark the day's run as skipped ("didn't go today"). */
export const skipRun = ({ userId, date, reason }) => postLog(runBody(userId, date, { km: 0, skipped: true, reason: reason || null }));

/** Undo a logged or skipped run: the day goes back to "not logged yet". */
export const clearRun = ({ userId, date }) => postLog(runBody(userId, date, { km: 0, cleared: true }));

/** Skip, or un-skip, the day's gym session. */
export const setGymSkipped = ({ userId, date, skipped }) => postLog({
  userId, planId: SKIP_PLAN_ID, planName: 'Skipped', date, exIdx: SKIP_EX_IDX, exName: 'Skipped gym',
  sets_data: JSON.stringify([{ skipped: !!skipped, at: Date.now() }]),
});

/** Save the morning soreness check-in. */
export const saveSoreness = ({ userId, date, soreness }) => postLog({
  userId, planId: CHECKIN_PLAN_ID, planName: 'Check-in', date, exIdx: CHECKIN_EX_IDX, exName: 'Morning check-in',
  sets_data: JSON.stringify([{ soreness, at: Date.now() }]),
});
