'use client';

// Wraps every screen. Starts error monitoring and the network-block guard, shows
// the banner when a network blocks the API, and asks who is training before any
// screen opens (lib/people.js).

import { Fragment, useEffect, useState } from 'react';
import ErrorMonitor from '@/components/ErrorMonitor';
import WhoPicker from '@/components/WhoPicker';
import { useMounted, useMsal } from '@/lib/me';
import { watchForUpdate } from '@/lib/appVersion';
import { installNetGuard, isBlocked, onBlockedChange } from '@/lib/netguard';

// At module load, not in an effect: child screens' effects run before a
// parent's, so an effect here would be too late for their first fetch.
installNetGuard();

function BlockedBanner() {
  const [on, setOn] = useState(isBlocked());
  useEffect(() => onBlockedChange(setOn), []);
  if (!on) return null;
  return (
    <div role="alert" style={{
      position: 'fixed', top: 'calc(10px + env(safe-area-inset-top))', left: '50%', transform: 'translateX(-50%)',
      width: 'calc(100% - 24px)', maxWidth: 456, zIndex: 500,
      background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)', borderRadius: 18,
      boxShadow: 'var(--e3)', padding: '12px 16px', fontSize: 13.5, lineHeight: 1.45,
    }}>
      <b>This network is blocking the Gym Dogs server.</b>{' '}
      <span style={{ color: 'var(--ink-2)' }}>Work Wi-Fi often does. Switch to mobile data or home Wi-Fi and it will load.</span>
    </div>
  );
}

// The phone's choice is unknown in the pre-built page, so draw nothing until it
// is live. The key gives each person a fresh screen: nothing on it carries over.
function PersonGate({ children }) {
  const { accounts } = useMsal();
  const id = accounts[0]?.localAccountId;
  if (!useMounted()) return <div style={{ minHeight: '100dvh', background: 'var(--bg)' }} />;
  return id ? <Fragment key={id}>{children}</Fragment> : <WhoPicker />;
}

export default function AppProvider({ children }) {
  useEffect(() => watchForUpdate(), []);
  return (
    <>
      <ErrorMonitor />
      <BlockedBanner />
      <PersonGate>{children}</PersonGate>
    </>
  );
}
