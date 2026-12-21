'use client';

// Gym Daddy's live card. Shows a readiness score, what he says right now, and
// (optionally) one line per goal. The words come from src/lib/gymDaddy.js;
// this file only draws them. `key` on the comment makes it fade in afresh
// every time the words change, so an update is noticed without a popup.

import { eyebrow } from '@/lib/ui';

const R = 20;
const CIRC = 2 * Math.PI * R;
const TONE = { up: '\u2191', down: '\u2193', flat: '\u2192', none: '\u00b7' };

export default function GymDaddyCard({ ready, headline, detail, goals, live = false, style, children }) {
  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 26, padding: 18,
      display: 'flex', flexDirection: 'column', gap: 14, ...style,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        {ready && (
          <div style={{ position: 'relative', width: 52, height: 52, flexShrink: 0 }} aria-label={`Readiness ${ready.score} out of 100, ${ready.label}`}>
            <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
              <circle cx="26" cy="26" r={R} fill="none" stroke="var(--soft)" strokeWidth="5" />
              <circle cx="26" cy="26" r={R} fill="none" stroke="var(--ember)" strokeWidth="5" strokeLinecap="round"
                strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - ready.score / 100)} transform="rotate(-90 26 26)"
                style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.22, 1, 0.36, 1)' }} />
            </svg>
            <span className="gd-disp" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 700 }}>{ready.score}</span>
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ ...eyebrow, letterSpacing: '0.14em', display: 'flex', alignItems: 'center', gap: 6 }}>
            Gym Daddy
            {live && <span style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--ember)' }} aria-hidden="true" />}
            {live && <span>Live</span>}
            {!live && ready && <span>&middot; {ready.label}</span>}
          </p>
          <p key={headline} className="gd-row" style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 700, lineHeight: 1.35 }} aria-live="polite">{headline}</p>
        </div>
      </div>
      {detail && <p key={detail} className="gd-row" style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ink-2)' }}>{detail}</p>}
      {children}
      {goals && goals.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
          {goals.map((g) => (
            <div key={g.key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <span aria-hidden="true" style={{
                width: 24, height: 24, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 14, fontWeight: 700, background: 'var(--soft)', color: g.tone === 'up' ? 'var(--ember)' : 'var(--ink-3)',
              }}>{TONE[g.tone] || TONE.none}</span>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45, color: 'var(--ink-2)' }}>
                <b style={{ color: 'var(--ink)' }}>{g.title}.</b> {g.text}
              </p>
            </div>
          ))}
        </div>
      )}
      {ready && !live && <p style={{ margin: 0, fontSize: 11, color: 'var(--ink-3)' }}>Readiness comes from your training load (days in a row, recent sets, how your runs felt) and this check-in. Not sleep or heart rate yet.</p>}
    </div>
  );
}
