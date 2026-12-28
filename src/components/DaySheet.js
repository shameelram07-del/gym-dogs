'use client';

// A day from the week plan, opened from Plan without starting anything.
// Shows what was logged that day (if anything), then the planned exercises.
// Tapping an exercise opens its picture or video and the form cue.

import { useState } from 'react';
import { eyebrow } from '@/lib/ui';
import { ExercisePhoto, ExerciseMedia } from '@/components/ExerciseArt';

function parseSets(log) {
  try {
    const s = typeof log.sets_data === 'string' ? JSON.parse(log.sets_data) : log.sets_data;
    return Array.isArray(s) ? s : [];
  } catch { return []; }
}
const isLogged = (s) => !!((s.reps && String(s.reps).trim()) || s.done);
const setText = (s) => (Number(s.kg) > 0 ? `${s.kg} kg × ${s.reps || '–'}` : `${s.reps || '–'} reps`);

// onMakeUp: set by Plan for a missed earlier day this week; shows a button to do
// that day's session today instead.
// onSwap: set by Plan for a later day this week; does that session today instead.
export default function DaySheet({ day, logs, isToday, onClose, onStart, onMakeUp, onSwap, todayName, starting, error }) {
  const [open, setOpen] = useState(null);
  const done = logs
    .slice().sort((a, b) => (Number(a.exIdx) || 0) - (Number(b.exIdx) || 0))
    .map((l) => ({ name: l.exName, sets: parseSets(l).filter(isLogged) }))
    .filter((x) => x.name && x.sets.length);
  const date = new Date(day.date + 'T12:00:00').toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'short' });

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div role="dialog" aria-label={`${day.name} day`} onClick={(e) => e.stopPropagation()} style={{
        width: '100%', maxWidth: 480, maxHeight: '88dvh', overflowY: 'auto', overscrollBehavior: 'contain',
        background: 'var(--card)', borderTop: '1px solid var(--line)', borderRadius: '26px 26px 0 0',
        padding: '18px 20px calc(24px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 16,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <p style={{ ...eyebrow, letterSpacing: '0.14em', marginBottom: 6 }}>{date}{day.rotation ? ` · Week ${day.rotation}` : ''}</p>
            <h2 className="gd-title" style={{ fontSize: 44 }}>{day.name}.</h2>
          </div>
          <button onClick={onClose} style={{ minHeight: 44, minWidth: 44, background: 'none', border: 'none', color: 'var(--ink-2)', fontSize: 14, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>Close</button>
        </div>

        {done.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p style={{ ...eyebrow, letterSpacing: '0.14em' }}>What you did</p>
            {done.map((x, i) => (
              <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12, borderRadius: 16, background: 'var(--soft)' }}>
                <ExercisePhoto name={x.name} size={44} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{x.name}</p>
                  <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5 }}>{x.sets.map(setText).join(' · ')}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={{ ...eyebrow, letterSpacing: '0.14em' }}>{done.length ? 'The plan' : `${day.exercises.length} exercises · tap one to see it`}</p>
          {day.exercises.map((e, i) => {
            const isOpen = open === i;
            return (
              <div key={i} style={{ borderRadius: 16, background: 'var(--soft)', border: isOpen ? '1px solid var(--accent)' : '1px solid transparent', overflow: 'hidden' }}>
                <button onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen} style={{
                  width: '100%', display: 'flex', gap: 12, alignItems: 'center', padding: 12, background: 'none', border: 'none',
                  color: 'var(--ink)', textAlign: 'left', cursor: 'pointer', minHeight: 64,
                }}>
                  <ExercisePhoto name={e.name} size={44} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 700 }}>{e.name}</span>
                    <span style={{ display: 'block', fontSize: 13, color: 'var(--ink-2)', marginTop: 2 }}>{e.sets} sets · {e.reps}</span>
                  </span>
                  <span aria-hidden="true" style={{ color: 'var(--ink-3)', fontSize: 18, transform: isOpen ? 'rotate(90deg)' : 'none' }}>&rsaquo;</span>
                </button>
                {isOpen && (
                  <div style={{ padding: '0 12px 14px' }}>
                    <ExerciseMedia name={e.name} margin="0" />
                    {e.cue && <p style={{ margin: '12px 2px 0', fontSize: 14, lineHeight: 1.55, color: 'var(--ink-2)' }}>{e.cue}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {isToday && onStart && (
          <button onClick={onStart} disabled={starting} className="gd-slant" style={{
            minHeight: 58, fontSize: 16, fontWeight: 700, border: 'none', background: 'var(--grad)', color: 'var(--on-accent)',
            letterSpacing: '0.04em', textTransform: 'uppercase', cursor: 'pointer', opacity: starting ? 0.7 : 1,
          }}>
            {starting ? 'Starting…' : done.length ? 'Open today\u2019s session' : 'Start gym session'}
          </button>
        )}
        {!isToday && onMakeUp && (
          <>
            <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5 }}>
              Missed it? Do this session today instead. It will count as {day.day}&rsquo;s workout.
            </p>
            <button onClick={onMakeUp} disabled={starting} className="gd-slant" style={{
              minHeight: 58, fontSize: 16, fontWeight: 700, border: 'none', background: 'var(--grad)', color: 'var(--on-accent)',
              letterSpacing: '0.04em', textTransform: 'uppercase', cursor: 'pointer', opacity: starting ? 0.7 : 1,
            }}>
              {starting ? 'Starting…' : 'Do this session today'}
            </button>
          </>
        )}
        {!isToday && onSwap && (
          <>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5 }}>
              Rather do this one today?{todayName ? ` ${todayName} moves to later in the week.` : ''}
            </p>
            <button onClick={onSwap} disabled={starting} className="gd-slant" style={{
              minHeight: 58, fontSize: 16, fontWeight: 700, border: 'none', background: 'var(--grad)', color: 'var(--on-accent)',
              letterSpacing: '0.04em', textTransform: 'uppercase', cursor: 'pointer', opacity: starting ? 0.7 : 1,
            }}>
              {starting ? 'Starting…' : `Do ${day.name} today`}
            </button>
          </>
        )}
        {error && <p role="alert" style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--red-ink)' }}>{error}</p>}
      </div>
    </div>
  );
}
