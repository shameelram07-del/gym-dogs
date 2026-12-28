'use client';

// The rows you type into while training, shaped by the exercise (lib/sets.js):
// kg and reps, kg and reps per arm, or just minutes / seconds.

const box = (on) => ({ display: 'flex', alignItems: 'center', background: on ? 'var(--accent-tint)' : 'var(--soft)', borderRadius: 10, padding: '0 2px', minHeight: 44, minWidth: 0 });
const stepBtn = { background: 'none', border: 'none', color: 'var(--ink-2)', fontSize: 20, cursor: 'pointer', padding: 0, lineHeight: 1, width: 32, height: 44, flexShrink: 0 };
const input = (on) => ({ flex: 1, background: 'none', border: 'none', color: on ? 'var(--accent-strong)' : 'var(--ink)', fontSize: 16, fontWeight: 700, textAlign: 'center', outline: 'none', width: '100%', minWidth: 0 });

function Field({ value, on, label, step, onStep, onChange }) {
  return (
    <div style={box(on)}>
      {step && <button onClick={() => onStep(-step)} aria-label={`Decrease ${step === 2.5 ? 'weight' : 'time'}: ${label}`} style={stepBtn}>&minus;</button>}
      <input type="number" min="0" inputMode={step === 2.5 ? 'decimal' : 'numeric'} value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder="0" style={input(on)} />
      {step && <button onClick={() => onStep(step)} aria-label={`Increase ${step === 2.5 ? 'weight' : 'time'}: ${label}`} style={stepBtn}>+</button>}
    </div>
  );
}

export default function SetRows({ kind, sets, onChange, onStep, onDone }) {
  const timed = kind === 'mins' || kind === 'secs';
  const arms = kind === 'arms';
  const cols = timed ? '30px 1fr 40px' : '30px 1fr 1fr 40px';
  const heads = timed ? ['Set', kind === 'mins' ? 'Minutes' : 'Seconds', ''] : ['Set', arms ? 'Kg per arm' : 'Kg', 'Reps', ''];
  const num = { fontSize: 14, fontWeight: 700, color: 'var(--ink-3)', textAlign: 'center' };

  return (
    <>
      <div style={{ padding: '14px 18px 4px', display: 'grid', gridTemplateColumns: cols, gap: 8 }}>
        {heads.map((h, i) => (
          <p key={i} style={{ margin: 0, fontSize: 11, color: 'var(--ink-3)', fontWeight: 700, letterSpacing: '0.06em', textAlign: i === 0 ? 'center' : 'left', textTransform: 'uppercase' }}>{h}</p>
        ))}
      </div>
      <div style={{ padding: '0 18px 8px', display: 'flex', flexDirection: 'column', gap: arms ? 16 : 8 }}>
        {sets.map((set, i) => {
          const on = set.done;
          const field = (key, name, step) => (
            <Field value={set[key]} on={on} label={`Set ${i + 1} ${name}`} step={step} onStep={(d) => onStep(i, d, key)} onChange={(v) => onChange(i, key, v)} />
          );
          return (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: cols, gap: 8, alignItems: 'center' }}>
              <div style={num}>{i + 1}{arms && <span style={{ color: 'var(--ink)' }}> L</span>}</div>
              {timed ? field('reps', kind === 'mins' ? 'minutes' : 'seconds', kind === 'mins' ? 1 : 5) : (
                <>
                  {field('kg', arms ? 'left arm kg' : 'kg', 2.5)}
                  {field('reps', arms ? 'left arm reps' : 'reps')}
                </>
              )}
              <button onClick={() => onDone(i)} aria-label="mark set done" aria-pressed={!!on} style={{
                gridRow: arms ? '1 / span 2' : undefined, gridColumn: timed ? 3 : 4,
                width: 34, height: 34, borderRadius: '50%', border: `2px solid ${on ? 'var(--accent)' : 'var(--line)'}`,
                background: on ? 'var(--accent)' : 'transparent',
                color: on ? 'var(--on-accent)' : 'transparent', fontSize: 15, cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto',
                boxShadow: on ? '0 0 12px var(--accent-glow)' : 'none',
                animation: on ? 'gdPop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1)' : 'none',
              }}>✓</button>
              {arms && (
                <>
                  <div style={num}>{i + 1}<span style={{ color: 'var(--ink)' }}> R</span></div>
                  {field('kgR', 'right arm kg', 2.5)}
                  {field('repsR', 'right arm reps')}
                </>
              )}
            </div>
          );
        })}
        {arms && <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.5 }}>Same on both arms? Fill in L and tick. R copies it.</p>}
      </div>
    </>
  );
}
