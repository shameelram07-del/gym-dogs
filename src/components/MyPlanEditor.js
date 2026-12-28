'use client';

// Make or change your own week: seven days, each a rest day or a named session
// with exercises from the library. Nothing is saved until Save is tapped.

import { useState } from 'react';
import { exerciseLibrary, muscleGroups } from '@/lib/exercises';
import { myPlanFrom, saveMyPlan, WEEK_ORDER } from '@/lib/myPlan';
import { captureError } from '@/lib/monitoring';
import { ExercisePhoto } from '@/components/ExerciseArt';
import { eyebrow, chip, inputStyle } from '@/lib/ui';

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const NAMES = ['Full Body', 'Upper', 'Lower', 'Glutes', 'Push', 'Pull', 'Legs', 'Cardio'];
const screen = { position: 'fixed', inset: 0, zIndex: 300, background: 'var(--bg)', color: 'var(--ink)', display: 'flex', justifyContent: 'center' };
const column = { width: '100%', maxWidth: 480, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top)' };
const plain = { minHeight: 44, minWidth: 44, background: 'none', border: 'none', color: 'var(--ink-2)', fontSize: 15, fontWeight: 600, cursor: 'pointer', padding: '0 4px' };
const gold = { minHeight: 58, width: '100%', fontSize: 16, fontWeight: 700, border: 'none', background: 'var(--grad)', color: 'var(--on-accent)', letterSpacing: '0.04em', textTransform: 'uppercase', cursor: 'pointer' };
const footer = { padding: '12px 20px calc(16px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--line)' };
const step = { width: 44, height: 44, borderRadius: 12, border: 'none', background: 'var(--card)', color: 'var(--ink)', fontSize: 20, fontWeight: 700, cursor: 'pointer' };

export default function MyPlanEditor({ userId, logs, onClose, onSaved }) {
  const [before] = useState(() => myPlanFrom(logs));
  const [days, setDays] = useState(() => {
    const out = {};
    for (const d of WEEK_ORDER) out[d] = { name: before?.days[d]?.name || '', exercises: (before?.days[d]?.exercises || []).map((e) => ({ ...e })) };
    return out;
  });
  const [open, setOpen] = useState(null);     // weekday being edited
  const [picking, setPicking] = useState(false);
  const [group, setGroup] = useState('LEGS');
  const [find, setFind] = useState('');
  const [changed, setChanged] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (dow, patch) => { setChanged(true); setDays((all) => ({ ...all, [dow]: { ...all[dow], ...patch } })); };
  const setEx = (i, patch) => set(open, { exercises: days[open].exercises.map((e, j) => (j === i ? { ...e, ...patch } : e)) });
  const move = (i) => { const l = [...days[open].exercises]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; set(open, { exercises: l }); };
  const count = WEEK_ORDER.filter((d) => days[d].exercises.length).length;

  async function save() {
    setSaving(true); setError('');
    try {
      await saveMyPlan(userId, days, before);
      onSaved();
    } catch (e) {
      setError('Not saved. Check your connection and try again.');
      captureError(e, { screen: 'plan', action: 'save-my-plan', endpoint: 'gymLogs' });
      setSaving(false);
    }
  }

  // ── Pick exercises for the open day ──
  if (open !== null && picking) {
    const q = find.trim().toLowerCase();
    const list = q ? muscleGroups.flatMap((g) => exerciseLibrary[g] || []).filter((e) => e.name.toLowerCase().includes(q)) : exerciseLibrary[group] || [];
    const chosen = days[open].exercises;
    const toggle = (e) => set(open, {
      exercises: chosen.some((x) => x.name === e.name) ? chosen.filter((x) => x.name !== e.name) : [...chosen, { name: e.name, sets: e.defaultSets || 3, reps: e.defaultReps || '10' }],
    });
    return (
      <div role="dialog" aria-label="Pick exercises" style={screen}><div style={column}>
        <div style={{ padding: '18px 20px 12px' }}>
          <h2 className="gd-title" style={{ fontSize: 40, marginBottom: 14 }}>Exercises.</h2>
          <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search, e.g. glute" aria-label="Search exercises" style={{ ...inputStyle, fontSize: 16, minHeight: 48 }} />
          {!q && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              {muscleGroups.map((g) => <button key={g} onClick={() => setGroup(g)} aria-pressed={group === g} style={{ ...chip(group === g), minHeight: 40 }}>{g}</button>)}
            </div>
          )}
        </div>
        <div style={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', padding: '4px 20px 20px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {list.length === 0 && <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-2)' }}>Nothing matches that. Try a shorter word.</p>}
          {list.map((e) => {
            const on = chosen.some((x) => x.name === e.name);
            return (
              <button key={e.name} onClick={() => toggle(e)} aria-pressed={on} style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: 12, minHeight: 64, flexShrink: 0, borderRadius: 16, textAlign: 'left', cursor: 'pointer', font: 'inherit',
                background: on ? 'var(--accent)' : 'var(--card)', color: on ? 'var(--on-accent)' : 'var(--ink)', border: '1px solid var(--line)',
              }}>
                <ExercisePhoto name={e.name} size={44} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 700 }}>{e.name}
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 500, opacity: 0.75, marginTop: 2 }}>{e.equipment}</span></span>
                <span aria-hidden="true" style={{ fontSize: 20, fontWeight: 700 }}>{on ? '✓' : '+'}</span>
              </button>
            );
          })}
        </div>
        <div style={footer}><button onClick={() => { setPicking(false); setFind(''); }} className="gd-slant" style={gold}>Done &middot; {chosen.length} picked</button></div>
      </div></div>
    );
  }

  // ── One day ──
  if (open !== null) {
    const d = days[open];
    return (
      <div role="dialog" aria-label={DAY[open]} style={screen}><div style={column}>
        <div style={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', padding: '18px 20px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h2 className="gd-title" style={{ fontSize: 44 }}>{DAY[open]}.</h2>
          <div>
            <p style={{ ...eyebrow, marginBottom: 10 }}>Call it</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              {NAMES.map((n) => <button key={n} onClick={() => set(open, { name: n })} aria-pressed={d.name === n} style={{ ...chip(d.name === n), minHeight: 40, fontSize: 13 }}>{n}</button>)}
            </div>
            <input value={d.name} maxLength={20} onChange={(e) => set(open, { name: e.target.value })} placeholder="Or type your own" aria-label="Session name" style={{ ...inputStyle, fontSize: 16, minHeight: 48 }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p style={{ ...eyebrow, marginBottom: 2 }}>Exercises</p>
            {d.exercises.length === 0 && <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-2)' }}>None yet, so this is a rest day.</p>}
            {d.exercises.map((e, i) => (
              <div key={e.name} style={{ padding: 12, borderRadius: 16, background: 'var(--soft)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <ExercisePhoto name={e.name} size={44} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 700 }}>{e.name}</span>
                  {i > 0 && <button onClick={() => move(i)} aria-label={`Move ${e.name} up`} style={plain}>&uarr;</button>}
                  <button onClick={() => set(open, { exercises: d.exercises.filter((_, j) => j !== i) })} aria-label={`Remove ${e.name}`} style={plain}>✕</button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                  <button onClick={() => setEx(i, { sets: Math.max(1, Number(e.sets) - 1) })} aria-label={`Fewer sets of ${e.name}`} style={step}>&minus;</button>
                  <span style={{ minWidth: 52, textAlign: 'center', fontSize: 14, fontWeight: 700 }}>{e.sets} set{Number(e.sets) === 1 ? '' : 's'}</span>
                  <button onClick={() => setEx(i, { sets: Math.min(8, Number(e.sets) + 1) })} aria-label={`More sets of ${e.name}`} style={step}>+</button>
                  <input value={e.reps} maxLength={16} onChange={(ev) => setEx(i, { reps: ev.target.value })} aria-label={`Reps of ${e.name}`} style={{ ...inputStyle, flex: 1, width: 0, minHeight: 44, padding: '0 10px', fontSize: 16, background: 'var(--card)' }} />
                  <span style={{ fontSize: 13, color: 'var(--ink-2)' }}>{/sec|min|max/i.test(e.reps) ? '' : 'reps'}</span>
                </div>
              </div>
            ))}
            <button onClick={() => setPicking(true)} style={{ minHeight: 56, borderRadius: 16, border: '1px dashed var(--ink-3)', background: 'transparent', color: 'var(--ink)', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>+ Add exercises</button>
            {d.exercises.length > 0 && <button onClick={() => set(open, { name: '', exercises: [] })} style={plain}>Make this a rest day</button>}
          </div>
        </div>
        <div style={footer}><button onClick={() => setOpen(null)} className="gd-slant" style={gold}>Done</button></div>
      </div></div>
    );
  }

  // ── The week ──
  return (
    <div role="dialog" aria-label="My plan" style={screen}><div style={column}>
      <div style={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', padding: '18px 20px 24px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="gd-title" style={{ fontSize: 44 }}>My plan.</h2>
          <button onClick={() => (changed && !leaving ? setLeaving(true) : onClose())} style={plain}>{leaving ? 'Discard' : 'Close'}</button>
        </div>
        <p role={leaving ? 'alert' : undefined} style={{ margin: '0 0 8px', fontSize: 14, lineHeight: 1.5, color: 'var(--ink-2)' }}>
          {leaving ? 'You have changes that aren\u2019t saved. Tap Discard to lose them, or save below.' : 'Tap a day to add a session. Days left empty are rest days. It repeats every week.'}
        </p>
        {WEEK_ORDER.map((dow) => {
          const d = days[dow]; const on = d.exercises.length > 0;
          return (
            <button key={dow} onClick={() => { setLeaving(false); setOpen(dow); }} style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', minHeight: 64, borderRadius: 18, textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'var(--ink)',
              background: on ? 'var(--card)' : 'transparent', border: on ? '1px solid var(--line)' : '1px dashed var(--line)',
            }}>
              <span style={{ width: 44, fontSize: 14, fontWeight: 700, color: 'var(--ink-2)' }}>{DAY[dow].slice(0, 3)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 700, color: on ? 'var(--ink)' : 'var(--ink-3)' }}>{on ? d.name || 'Workout' : 'Rest'}</span>
                {on && <span style={{ display: 'block', fontSize: 13, color: 'var(--ink-2)', marginTop: 2 }}>{d.exercises.length} exercise{d.exercises.length === 1 ? '' : 's'}</span>}
              </span>
              <span aria-hidden="true" style={{ fontSize: 20, color: 'var(--ink-3)' }}>{on ? '\u203a' : '+'}</span>
            </button>
          );
        })}
      </div>
      <div style={footer}>
        {error && <p role="alert" style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--red-ink)' }}>{error}</p>}
        <button onClick={save} disabled={saving || !count} className="gd-slant" style={{ ...gold, opacity: saving || !count ? 0.5 : 1 }}>
          {saving ? 'Saving…' : count ? `Save plan · ${count} day${count === 1 ? '' : 's'} a week` : 'Add a session first'}
        </button>
      </div>
    </div></div>
  );
}
