'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useMsal, useUserId } from '@/lib/me';
import BottomNav from '@/components/BottomNav';
import Reveal from '@/components/Reveal';
import Avatar from '@/components/coach/Avatar';
import ClientList from '@/components/coach/ClientList';
import SessionBuilder from '@/components/coach/SessionBuilder';
import { useSessionBuilder } from '@/components/coach/useSessionBuilder';
import { captureError } from '@/lib/monitoring';
import { isCoach } from '@/lib/coach';
import { PEOPLE, hasBuiltInPlan } from '@/lib/people';

const CLIENTS_URL = 'https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api/clients';

/**
 * A person, not a scheduled task.
 *
 * The timer functions stamp a heartbeat doc into the `users` container so
 * "did this timer actually fire?" has an answer (`lib/heartbeat.js` in the API).
 * Those docs carry `type: "heartbeat"` and a userId of `heartbeat_<function>`,
 * but `clients` doesn't SELECT `type`, so costReport, dayWrap, weighInReminder
 * and keepWarm arrived here looking like four members who had never trained —
 * counted in "trained today" and in "Goes out to" along with everyone real.
 *
 * The userId prefix is the flag that already reaches the browser, so that is
 * what gets filtered on. Filtered HERE rather than in ClientList because the
 * publish step reads the same list. The tidier fix is `WHERE c.type != 'heartbeat'`
 * in the API's clients query — that is a manual zip redeploy, so it is written
 * up in docs/status.md rather than done quietly.
 */
// A real member has an Entra account id (a GUID). The backend's own records
// in the users container (heartbeats, AI-budget ledger) came back as clients
// named "Athlete" after the database reset; none of them has a GUID id.
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// People who make their own plan aren't clients: they never read published
// sessions, and their weight and training stay on their own profile.
const ownPlanner = (id) => PEOPLE.some((p) => p.id === id && !hasBuiltInPlan(id));
const isRealMember = (c) => !!c && GUID.test(String(c.userId || '').trim()) && !ownPlanner(String(c.userId).trim());
const CLIENTS_KEY = process.env.NEXT_PUBLIC_API_KEY;

const TABS = [
  { key: 'clients', label: 'Clients' },
  { key: 'session', label: 'Session' },
];

/**
 * Every tab stays mounted; only one is shown.
 *
 * This is the point of the wrapper. `{view === 'session' && <SessionBuilder/>}`
 * would unmount the builder the moment you glanced at Challenges, silently
 * destroying a session you had not published yet — and the old single-component
 * screen preserved that work by accident, so a split done carelessly would have
 * been a straight regression. Hiding rather than unmounting protects it
 * deliberately, and does the same for a half-filled challenge form.
 */
function Panel({ show, children }) {
  return (
    <div style={{ display: show ? 'flex' : 'none', flexDirection: 'column', gap: 16 }}>
      {children}
    </div>
  );
}

export default function CoachDashboard() {
  const router = useRouter();
  const { accounts } = useMsal();
  const coach = isCoach(accounts[0]);
  const me = useUserId();
  // Client-side guard only — the API must enforce coach access too. userId
  // stays null for a non-coach, so nothing below renders or fetches.
  const userId = coach ? me : null;
  const [view, setView] = useState('clients');
  const [clients, setClients] = useState([]);
  const [clientsLoading, setClientsLoading] = useState(true);

  useEffect(() => { if (!coach) router.replace('/dashboard'); }, [coach, router]);

  // Every signed-up user with live stats. Fetched here rather than inside
  // ClientList because the publish step needs the same list for "Goes out to".
  useEffect(() => {
    if (!userId) return;
    (async () => {
      try {
        const res = await fetch(CLIENTS_URL, { headers: { 'x-functions-key': CLIENTS_KEY || '' } });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) setClients(data.filter(isRealMember));
        } else {
          captureError(new Error(`clients failed (${res.status})`), {
            screen: 'coach', action: 'load-clients', endpoint: 'clients', status: res.status,
          });
        }
      } catch (e) {
        // "No clients yet" and "the call failed" render identically.
        captureError(e, { screen: 'coach', action: 'load-clients', endpoint: 'clients' });
      } finally { setClientsLoading(false); }
    })();
  }, [userId]);

  // Held here, not inside SessionBuilder — see the note in the hook.
  const builder = useSessionBuilder({ userId, clients });

  if (!userId) return null;

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--ink)', paddingBottom: 100 }}>

      <div style={{ padding: '52px 20px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <p style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>Build today&rsquo;s session</p>
          <h1 className="gd-title">Coach.</h1>
        </div>
        <Avatar initials="SC" size={42} />
      </div>

      <div style={{ padding: '0 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>

        <Reveal>
          <div style={{ display: 'flex', background: 'var(--soft)', borderRadius: 14, padding: 4, gap: 4 }}>
            {TABS.map((tab) => {
              const on = view === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setView(tab.key)}
                  aria-pressed={on}
                  style={{
                    flex: 1, padding: 10, borderRadius: 11, border: 'none', cursor: 'pointer',
                    fontSize: 13, fontWeight: 700,
                    background: on ? 'var(--accent)' : 'transparent',
                    color: on ? 'var(--on-accent)' : 'var(--ink-3)',
                    boxShadow: on ? 'var(--e1)' : 'none',
                  }}
                >{tab.label}</button>
              );
            })}
          </div>
        </Reveal>

        <Panel show={view === 'clients'}>
          <ClientList clients={clients} loading={clientsLoading} />
        </Panel>

        <Panel show={view === 'session'}>
          <SessionBuilder b={builder} clients={clients} />
        </Panel>


      </div>

      <BottomNav />
    </div>
  );
}
