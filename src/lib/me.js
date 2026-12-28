'use client';

// Who is using the app. There is no login (removed Nov 2026): the first screen
// asks who is training (lib/people.js) and this stands in for `useMsal()` from
// @azure/msal-react, returning the shape the pages already read
// (accounts[0].localAccountId, inProgress, instance).
//
// To bring real login back: restore MsalProvider in layout.js and point the
// imports of `useMsal` back at '@azure/msal-react'.

import { useSyncExternalStore } from 'react';
import { PEOPLE, currentPerson, onPersonChange } from '@/lib/people';

const stateFor = (p) => ({
  accounts: p ? [{ localAccountId: p.id, name: p.name, username: '', idTokenClaims: {} }] : [],
  inProgress: 'none',
  instance: { logoutRedirect: () => {} },
});
// One object per person, so React sees the same value until the person changes.
const NOBODY = stateFor(null);
const STATES = new Map(PEOPLE.map((p) => [p.id, stateFor(p)]));

export function useMsal() {
  return useSyncExternalStore(onPersonChange, () => STATES.get(currentPerson()?.id) || NOBODY, () => NOBODY);
}

const never = () => () => {};

/**
 * False in the pre-built HTML and while React attaches to it, true from then on.
 * Anything that depends on the phone (today's date, saved settings) must wait
 * for this, or React logs a hydration mismatch (error #418).
 */
export function useMounted() {
  return useSyncExternalStore(never, () => true, () => false);
}

/** The signed-in user's id, or null until the page is live on the phone. */
export function useUserId() {
  const { accounts } = useMsal();
  return useMounted() ? accounts[0]?.localAccountId ?? null : null;
}
