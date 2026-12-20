'use client';

import { useRouter, usePathname } from 'next/navigation';

const ICONS = {
  home:     <><path d="M3 11l9-8 9 8" /><path d="M5 10v10h14V10" /></>,
  plan:     <><rect x="4" y="5" width="16" height="16" rx="2" /><path d="M8 3v4M16 3v4M4 10h16M8 14h3M8 17h6" /></>,
  eat:      <><path d="M4 3v6a2 2 0 0 0 2 2h.5a2 2 0 0 0 2-2V3" /><path d="M6.25 11v10" /><path d="M20 14V3a4.5 4.5 0 0 0-4 4.5V12a2 2 0 0 0 2 2h2zm0 0v7" /></>,
  progress: <><path d="M4 19V5M4 19h16M8 16l4-5 3 3 5-7" /></>,
  profile:  <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-4 3-6 7-6s7 2 7 6" /></>,
};

export default function BottomNav() {
  const router = useRouter();
  const pathname = usePathname();

  // Five tabs (Dec 2026). Train is no longer a tab: Start opens it full screen.
  // Coach's builder lives under Plan. Highlighting follows the section, so
  // Train counts as Plan and History as Progress.
  const tabs = [
    { label: 'Today',    key: 'home',     href: '/dashboard', also: [] },
    { label: 'Plan',     key: 'plan',     href: '/plan',      also: ['/workout', '/coach', '/exercise'] },
    { label: 'Eat',      key: 'eat',      href: '/nutrition', also: [] },
    { label: 'Progress', key: 'progress', href: '/progress',  also: ['/history'] },
    { label: 'You',      key: 'profile',  href: '/profile',   also: [] },
  ];

  return (
    // Liquid glass: a floating frosted bar the page scrolls under.
    <nav aria-label="Main" style={{
      position: 'fixed',
      bottom: 'calc(12px + env(safe-area-inset-bottom))', left: '50%', transform: 'translateX(-50%)',
      width: 'calc(100% - 24px)', maxWidth: 456, height: 68, boxSizing: 'border-box',
      borderRadius: 28, padding: '0 6px',
      background: 'var(--nav-bg)',
      backdropFilter: 'blur(22px) saturate(160%)',
      WebkitBackdropFilter: 'blur(22px) saturate(160%)',
      border: '1px solid var(--line)',
      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 12px 32px rgba(0,0,0,0.45)',
      display: 'flex', alignItems: 'center',
      zIndex: 100,
    }}>
      {tabs.map((item) => {
        const active = pathname === item.href || item.also.includes(pathname);
        return (
          <button
            key={item.href}
            onClick={() => router.push(item.href)}
            aria-current={active ? 'page' : undefined}
            aria-label={item.label}
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 2,
              color: active ? 'var(--accent)' : 'var(--ink-3)',
              position: 'relative',
              // The press scale on `button` is wrong for a nav tab — the whole
              // bar appears to flinch. Colour and the indicator carry the state.
              transform: 'none',
              transition: 'color 0.2s ease',
            }}
          >
            {/* Selected tab: a soft pill behind the icon, iOS style. */}
            <span style={{
              width: 44, height: 30, borderRadius: 15, display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: active ? 'var(--accent-tint)' : 'transparent', transition: 'background-color 0.2s ease',
            }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
              stroke="currentColor"
              // A hair heavier when selected. At 24px this reads as weight
              // rather than as a different icon, which is the point.
              strokeWidth={active ? 2.2 : 1.8}
              strokeLinecap="round" strokeLinejoin="round"
              style={{ transition: 'stroke-width 0.2s ease' }}>
              {ICONS[item.key]}
            </svg>
            </span>
            {/* Fixed weight on purpose. This was 500 -> 700 on selection, and
                since bolder text is WIDER, every tab label physically shifted
                each time you navigated. Colour and the bar say "selected"
                without moving the layout. */}
            <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.01em' }}>
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
