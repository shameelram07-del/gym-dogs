// How a set is logged and read, in one place (28 Dec 2026). Pure.
//
//   'kg'    kg and reps
//   'arms'  kg and reps for each arm: { kg, reps } is the left, { kgR, repsR } the right
//   'mins'  cardio: minutes only, kept in `reps`
//   'secs'  a hold such as a plank: seconds only, kept in `reps`
//
// Time stays in `reps` so everything that asks "was this set done?" still works,
// and so cardio logged before this (minutes typed under Reps) reads correctly.
// Older one-arm sets have no right side; they show as they were typed.

import { exerciseLibrary } from '@/lib/exercises';

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const CARDIO = new Set(exerciseLibrary.CARDIO.map((e) => e.name));
const HOLD = /\bplank\b/i;
const ONE_ARM = /\b(single|one)[- ]arm\b|^Concentration Curl$|^Cable Lat Pull-Around$|^Dumbbell Preacher Curl$/i;

export function trackingOf(name) {
  const n = String(name || '');
  if (CARDIO.has(n)) return 'mins';
  if (HOLD.test(n)) return 'secs';
  return ONE_ARM.test(n) ? 'arms' : 'kg';
}
export const isTimed = (name) => ['mins', 'secs'].includes(trackingOf(name));

const has = (v) => !!String(v ?? '').trim();
/** Done: something entered besides kg (kg is pre-filled from last time), or ticked. */
export const isLogged = (s) => !!s && (has(s.reps) || has(s.repsR) || !!s.done);
/** Anything at all in the row, pre-filled kg included. */
export const hasAnything = (s) => !!s && !!(s.kg || s.reps || s.kgR || s.repsR || s.done);

/** Kilos moved in a set, both arms added up. Time moves none. */
export const setVolume = (s, name) => (!s || isTimed(name) ? 0 : num(s.kg) * num(s.reps) + num(s.kgR) * num(s.repsR));
/** Heaviest weight in a set, on either arm. */
export const setTopKg = (s, name) => (!s || isTimed(name) ? 0 : Math.max(num(s.kg), num(s.kgR)));

const one = (kg, reps) => (num(kg) > 0 ? `${kg} kg × ${has(reps) ? reps : '–'}` : `${has(reps) ? reps : '–'} reps`);
/** A set in words: "20 kg × 10", "20 min", "L 20 kg × 10, R 18 kg × 8". */
export function setText(s, name) {
  const kind = trackingOf(name);
  if (kind === 'mins') return has(s.reps) ? `${s.reps} min` : 'Done';
  if (kind === 'secs') return has(s.reps) ? `${s.reps} sec` : 'Done';
  if (kind === 'arms' && (has(s.kgR) || has(s.repsR))) {
    return num(s.kg) === num(s.kgR) && num(s.reps) === num(s.repsR)
      ? `${one(s.kg, s.reps)} each arm`
      : `L ${one(s.kg, s.reps)}, R ${one(s.kgR, s.repsR)}`;
  }
  return one(s.kg, s.reps);
}

/** What the plan asks for: "3 sets · 10-12 reps", "1 set · 15-20 min". */
export function targetText(ex) {
  const n = Number(ex.sets) || 0;
  const reps = String(ex.reps || '');
  const unit = trackingOf(ex.name) === 'arms' && !/each/i.test(reps) ? ' reps each arm' : /min|sec|each|max/i.test(reps) ? '' : isTimed(ex.name) ? '' : ' reps';
  return `${n} set${n === 1 ? '' : 's'} · ${reps}${unit}`;
}
