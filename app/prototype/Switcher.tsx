'use client';
// PROTOTYPE: floating variant switcher + role picker. Throwaway; never fold into main.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Role, useStore } from './store';

export function PrototypeSwitcher({ variants, current }: { variants: { key: string; name: string }[]; current: string }) {
  const router = useRouter();
  const { role, setRole } = useStore();
  const idx = Math.max(0, variants.findIndex((v) => v.key === current));
  const go = (i: number) => router.replace(`/prototype?variant=${variants[(i + variants.length) % variants.length].key}`);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') go(idx - 1);
      if (e.key === 'ArrowRight') go(idx + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (process.env.NEXT_PUBLIC_HIDE_PROTOTYPE_BAR === '1') return null; // demo deploy keeps the bar on; set this to hide it
  return (
    <div className="proto-bar">
      <button onClick={() => go(idx - 1)} aria-label="Previous variant">‹</button>
      <span><b>{variants[idx].key}</b> {variants[idx].name}</span>
      <button onClick={() => go(idx + 1)} aria-label="Next variant">›</button>
      <select value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="Pretend to be">
        <option value="treasurer">As Treasurer</option>
        <option value="assistant">As Assistant</option>
        <option value="viewer">As Viewer</option>
      </select>
    </div>
  );
}
