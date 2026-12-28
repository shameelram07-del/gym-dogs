'use client';

// First screen: who is training? No password (see lib/people.js). The phone
// remembers the answer; You has a Switch person button.

import { PEOPLE, setPerson } from '@/lib/people';
import { eyebrow } from '@/lib/ui';

export default function WhoPicker() {
  return (
    <main style={{ minHeight: '100dvh', boxSizing: 'border-box', background: 'var(--bg)', color: 'var(--ink)', padding: '72px 22px 40px' }}>
      <p style={{ ...eyebrow, fontSize: 13, letterSpacing: '0.14em' }}>Gym Dogs</p>
      <h1 className="gd-mega" aria-label="Who's training?" style={{ fontSize: 'clamp(64px, 20.5vw, 84px)', margin: '14px 0 40px' }}>
        Who&rsquo;s<br /><span style={{ color: 'transparent', WebkitTextStroke: '2px var(--ink)' }}>training?</span>
      </h1>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {PEOPLE.map((p, i) => (
          <button key={p.id} onClick={() => { window.scrollTo(0, 0); setPerson(p.id); }} style={{
            display: 'flex', alignItems: 'center', gap: 16, width: '100%', padding: 18, borderRadius: 24, textAlign: 'left',
            background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)', font: 'inherit', cursor: 'pointer',
          }}>
            <span aria-hidden="true" className="gd-disp" style={{
              width: 56, height: 56, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 22, fontWeight: 700,
              background: i === 0 ? 'var(--grad)' : 'var(--accent)', color: 'var(--on-accent)',
            }}>{p.nick.slice(0, 2)}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 19, fontWeight: 700 }}>{p.nick}</span>
              <span style={{ display: 'block', fontSize: 14, color: 'var(--ink-2)', marginTop: 2 }}>{p.about}</span>
            </span>
            <span aria-hidden="true" style={{ fontSize: 28, color: 'var(--ink-2)' }}>&rsaquo;</span>
          </button>
        ))}
      </div>
      <p style={{ margin: '22px 0 0', fontSize: 14, lineHeight: 1.5, color: 'var(--ink-2)' }}>This phone remembers you. To swap, open You and tap Switch person.</p>
    </main>
  );
}
