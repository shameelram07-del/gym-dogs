'use client';

// Pictures of Shameel doing each exercise (see src/lib/exerciseArt.js).
// ExercisePhoto: the small square thumbnail on a list row.
// ExerciseMedia: the big 16:9 picture, or a muted looping video where one exists.

import { useState } from 'react';
import { exerciseArt } from '@/lib/exerciseArt';

export function ExercisePhoto({ name, size = 80 }) {
  const [error, setError] = useState(false);
  const art = exerciseArt(name);
  if (!art || error) {
    return (
      <div style={{
        width: size, height: size, borderRadius: 14, flexShrink: 0,
        background: 'var(--soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: size * 0.4,
      }}>💪</div>
    );
  }
  return (
    <div style={{ width: size, height: size, borderRadius: 14, flexShrink: 0, overflow: 'hidden', border: '1px solid var(--line)', background: 'var(--soft)' }}>
      <img src={art.image} alt="" loading="lazy" onError={() => setError(true)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 40%' }} />
    </div>
  );
}

// The big picture on the open exercise card: a muted looping video where one
// exists (only ever one on screen, the open card), else the still. Reduced
// motion gets the still.
export function ExerciseMedia({ name, margin = '12px 18px 0' }) {
  const [failed, setFailed] = useState(false);
  // Only rendered once the plan has loaded in the browser, so window exists.
  const [still] = useState(() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  });
  const art = exerciseArt(name);
  if (!art || failed) return null;
  const box = { margin, borderRadius: 18, overflow: 'hidden', aspectRatio: '16 / 9', background: 'var(--soft)' };
  const fill = { width: '100%', height: '100%', objectFit: 'cover', display: 'block' };
  return (
    <div style={box}>
      {art.video && !still ? (
        <video key={art.video} src={art.video} poster={art.image} autoPlay muted loop playsInline preload="auto"
          aria-label={`${name} demo`} onError={() => setFailed(true)} style={fill} />
      ) : (
        <img src={art.image} alt={`${name} demo`} onError={() => setFailed(true)} style={fill} />
      )}
    </div>
  );
}
