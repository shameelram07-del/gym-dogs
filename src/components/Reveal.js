'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

const REDUCED = '(prefers-reduced-motion: reduce)';
const watchReduced = (cb) => { const m = window.matchMedia(REDUCED); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };

// Apple-style reveal: children fade in and rise as they enter the viewport.
// Usage: <Reveal delay={80}> ... </Reveal>  (delay in ms, staggers siblings)
// Respects the user's reduced-motion preference.
//
// `style` merges into the wrapper. It exists because this renders a real div:
// wrapping a flex child without passing its width/flex down collapses the
// layout. Optional — every existing caller is unaffected.
export default function Reveal({ children, delay = 0, y = 20, style }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  // Accessibility: skip the animation entirely if the user prefers reduced motion.
  const reduced = useSyncExternalStore(watchReduced, () => window.matchMedia(REDUCED).matches, () => false);
  const on = seen || reduced;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // An element inside a `display: none` subtree has no layout box, so it can
    // never intersect anything. Coach HQ keeps all three tab panels mounted and
    // hides the inactive ones — which is what stops a half-built session being
    // destroyed by a tab switch — so a Reveal in a hidden panel would otherwise
    // be relying on the observer firing again to escape opacity 0. Its first
    // report always arrives, so show it then: there is nothing to animate into view while it is hidden, and
    // "invisible content on a tab you just opened" is not a risk worth running.
    // getClientRects() is empty ONLY for a hidden subtree — content merely
    // scrolled below the fold is still laid out and keeps its rects.
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting || el.getClientRects().length === 0) {
          setSeen(true);
          io.disconnect();
        }
      },
      // threshold is a fraction of the ELEMENT, so a requirement like 0.12 is
      // unsatisfiable once the element is taller than ~8 screens — the observer
      // never fires and the content simply stays at opacity 0. The negative
      // bottom margin already expresses the real intent ("once it's properly on
      // screen") in a way that doesn't depend on how tall the content grows.
      { threshold: 0, rootMargin: '0px 0px -8% 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{
        opacity: on ? 1 : 0,
        transform: on ? 'none' : `translateY(${y}px)`,
        transition: `opacity 0.75s cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms, transform 0.75s cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms`,
        willChange: 'opacity, transform',
        ...style,
      }}
    >
      {children}
    </div>
  );
}
