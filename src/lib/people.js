// Who can use the app (28 Dec 2026). There is no password: the first screen asks
// who is training and this phone remembers the answer. Each person has their own
// id, and everything the API stores is filed under that id, so workouts, food,
// weight and streaks never mix. This is NOT security: anyone with the URL can
// pick either name. Nicknames only here, because this file ships to the browser.

import { COACH_ID } from '@/lib/coach';

export const PEOPLE = [
  { id: COACH_ID, nick: 'FullTimeKid', name: 'Shameel', about: '5-day plan' },
  { id: '3f0c1b7e-5a92-4d6e-9c48-b27d81e6a4f5', nick: 'Fluffy', name: 'Fluffy', about: 'Makes her own plan' },
];

const WHO_KEY = 'gd-who';
const listeners = new Set();
let memory = null; // used when the phone blocks localStorage (private mode)

/** The person this phone is set to, or null if nobody has been picked yet. */
export function currentPerson() {
  let id = memory;
  try { id = localStorage.getItem(WHO_KEY) || memory; } catch (e) { console.warn('people: storage unreadable', e); }
  return PEOPLE.find((p) => p.id === id) || null;
}

/** Pick a person, or null to go back to the "Who's training?" screen. */
export function setPerson(id) {
  memory = id;
  try {
    if (id) localStorage.setItem(WHO_KEY, id); else localStorage.removeItem(WHO_KEY);
  } catch (e) { console.warn('people: choice not remembered', e); }
  listeners.forEach((fn) => fn());
}

export function onPersonChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Shameel follows the built-in 5-day plan (lib/weekPlan.js); others make their own. */
export const hasBuiltInPlan = (userId) => userId === COACH_ID;

/** A localStorage key kept separate per person. Shameel keeps the original names. */
export const personKey = (key, userId) => (!userId || hasBuiltInPlan(userId) ? key : `${key}:${userId}`);

const INJURIES = { lower_back: 'lower back', knees: 'knee', shoulders: 'shoulder', wrists: 'wrist', neck: 'neck' };

/** Safety context added to every AI coach prompt. */
export function coachContext(userId, onboarding) {
  if (hasBuiltInPlan(userId)) return 'Context: he has L4/L5 disc problems, so never suggest deadlifts or loaded spinal bending or twisting.';
  const list = (onboarding?.injuries || []).map((k) => INJURIES[k]).filter(Boolean);
  return list.length ? `Context: they have ${list.join(' and ')} problems, so never suggest anything that loads those.` : '';
}
