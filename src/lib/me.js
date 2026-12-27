'use client';

// Single-user mode. Login was removed (Nov 2026): Shameel is the only user, so
// every screen runs as him. This stands in for `useMsal()` from
// @azure/msal-react and returns the same shape the pages already read
// (accounts[0].localAccountId, inProgress, instance), so the pages didn't need
// rewriting.
//
// To bring real login back: restore MsalProvider in layout.js and point the
// imports of `useMsal` back at '@azure/msal-react'.

import { useSyncExternalStore } from 'react';
import { COACH_ID } from '@/lib/coach';

const ME = {
  localAccountId: COACH_ID,
  name: 'Shameel',
  username: '',
  idTokenClaims: {},
};

const STATE = {
  accounts: [ME],
  inProgress: 'none',
  instance: { logoutRedirect: () => {} },
};

export function useMsal() {
  return STATE;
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
