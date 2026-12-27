'use client';

// Gym Daddy's end-of-day review on Home. The numbers come from
// src/lib/dayReview.js; `verdict` is the AI coach's line (or the plain-words
// fallback). Shown from 7 pm for today, and next morning for yesterday if it
// wasn't seen the night before.

import { eyebrow } from '@/lib/ui';

const fmtKg = (kg) => (kg >= 1000 ? `${(kg / 1000).toFixed(1)} t` : `${kg} kg`);

function Row({ label, children, good }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
      <span style={{ width: 44, flexShrink: 0, fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)' }}>{label}</span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 14, lineHeight: 1.5, color: good === false ? 'var(--ink-2)' : 'var(--ink)' }}>{children}</span>
    </div>
  );
}

export default function DayReviewCard({ review, isToday, verdict, onDismiss, style }) {
  const { gym, run, food, sore, score, tomorrow } = review;
  const gymText = gym.status === 'done'
    ? <>{gym.name || 'Session'} done &middot; {gym.exercises} exercises &middot; {gym.sets} sets &middot; {fmtKg(gym.kg)} lifted
        {gym.best && <><br />{gym.best.name} {gym.best.kg} kg &times; {gym.best.reps}{gym.best.delta > 0 ? <>, up {gym.best.delta} kg on last time</> : null}</>}</>
    : gym.status === 'rest' ? 'Rest day'
    : gym.status === 'skipped' ? `${gym.name || 'Session'} skipped`
    : isToday ? `${gym.name || 'Session'} not done yet` : `${gym.name || 'Session'} missed`;
  const runText = run.status === 'done' ? `${run.km} km${run.secs ? ` \u00b7 ${Math.floor(run.secs / 60)}:${String(Math.round(run.secs % 60)).padStart(2, '0')}` : ''}`
    : run.status === 'skipped' ? 'Skipped' : run.status === 'rest' ? 'Rest day' : 'Not logged';
  const foodText = food
    ? <>{food.kcal.toLocaleString()} / {food.targetKcal.toLocaleString()} kcal &middot; protein {food.p} / {food.targetP} g{food.p >= food.targetP * 0.9 ? '\u00a0\u2713' : ''}</>
    : 'Nothing logged';

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 26, padding: 18, display: 'flex', flexDirection: 'column', gap: 12, ...style }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <p style={{ ...eyebrow, letterSpacing: '0.12em' }}>Gym Daddy &middot; {isToday ? 'Your day' : 'Yesterday'}</p>
        <span className="gd-disp" aria-label={`Day score ${score} out of 10`} style={{ fontSize: 22, fontWeight: 700, color: 'var(--ember)' }}>
          {score}<span style={{ fontSize: 14, color: 'var(--ink-3)' }}>/10</span>
        </span>
      </div>
      <Row label="Gym" good={gym.status === 'done' || gym.status === 'rest'}>{gymText}</Row>
      <Row label="Run" good={run.status === 'done' || run.status === 'rest'}>{runText}</Row>
      <Row label="Food" good={!!food}>{foodText}</Row>
      {sore && <Row label="Body">Sore: {sore === 'none' ? 'not at all' : sore === 'bit' ? 'a bit' : 'very'}</Row>}
      <p key={verdict} style={{ margin: '2px 0 0', fontSize: 15, lineHeight: 1.55, fontStyle: 'italic', color: 'var(--ink)' }}>&ldquo;{verdict}&rdquo;</p>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        <span style={{ fontSize: 14, color: 'var(--ink-2)' }}>
          {tomorrow.day} &rarr; <b style={{ color: 'var(--ink)' }}>{tomorrow.rest ? 'Rest' : tomorrow.name}</b>
          {tomorrow.movedFrom ? ` (moved from ${tomorrow.movedFrom})` : ''}{!tomorrow.rest && tomorrow.run ? ' \u00b7 3 km run' : ''}
        </span>
        {onDismiss && (
          <button onClick={onDismiss} style={{ minHeight: 44, minWidth: 44, padding: '0 8px', background: 'none', border: 'none', color: 'var(--ink-2)', fontSize: 13, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>Got it</button>
        )}
      </div>
    </div>
  );
}
