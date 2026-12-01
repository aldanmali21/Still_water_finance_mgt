'use client';
// PROTOTYPE: searchable picker (replaces the native <select>). Popover on desktop, bottom sheet on phones.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icons';

export type Option = { id: string; name: string; hint?: string };

export function Combo({
  value, onChange, options, label, placeholder = 'Choose…', onCreate,
}: {
  value: string; onChange: (id: string) => void; options: Option[]; label: string; placeholder?: string;
  onCreate?: (name: string) => Promise<string | null> | string | null; // returns an error message, or null when it worked
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [act, setAct] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const cur = options.find((o) => o.id === value);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter((o) => o.name.toLowerCase().includes(t)) : options;
  }, [q, options]);
  const exact = options.some((o) => o.name.toLowerCase() === q.trim().toLowerCase());
  const canCreate = !!onCreate && q.trim().length > 0 && !exact;
  const total = list.length + (canCreate ? 1 : 0);

  useEffect(() => { setAct(0); }, [q, open]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const out = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', out);
    return () => document.removeEventListener('pointerdown', out);
  }, [open]);
  useEffect(() => { listRef.current?.querySelector('[data-act="1"]')?.scrollIntoView({ block: 'nearest' }); }, [act]);

  const close = () => { setOpen(false); setQ(''); setErr(null); };
  const pick = async (i: number) => {
    if (i < list.length) { onChange(list[i].id); close(); return; }
    if (canCreate && onCreate) {
      const e = await onCreate(q.trim());
      if (e) setErr(e); else close();
    }
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAct((a) => Math.min(total - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAct((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (total) pick(act); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  };

  return (
    <div className="combo" ref={root}>
      <span className="lbl">{label}</span>
      <button type="button" className="combo-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={cur ? '' : 'ph'}>{cur ? cur.name : placeholder}</span>
        {cur?.hint && <small>{cur.hint}</small>}
        <Icon name="chev" size={18} />
      </button>
      {open && (
        <>
          <div className="combo-backdrop" onClick={close} />
          <div className="combo-pop" role="dialog" aria-label={label}>
            <div className="combo-search">
              <Icon name="search" size={18} />
              <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} placeholder="Search categories" aria-label="Search categories" />
              <button type="button" className="icon-btn sheet-close" onClick={close} aria-label="Close"><Icon name="x" size={18} /></button>
            </div>
            <ul ref={listRef} role="listbox">
              {list.map((o, i) => (
                <li key={o.id} role="option" aria-selected={o.id === value} data-act={i === act ? 1 : 0}
                  className={`${i === act ? 'act' : ''} ${o.id === value ? 'sel' : ''}`}
                  onPointerEnter={() => setAct(i)} onClick={() => pick(i)}>
                  <span>{o.name}</span>{o.hint && <small>{o.hint}</small>}
                  {o.id === value && <Icon name="check" size={16} />}
                </li>
              ))}
              {canCreate && (
                <li role="option" aria-selected={false} data-act={act === list.length ? 1 : 0} className={`create ${act === list.length ? 'act' : ''}`}
                  onPointerEnter={() => setAct(list.length)} onClick={() => pick(list.length)}>
                  <Icon name="plus" size={16} /><span>Create category “{q.trim()}”</span>
                </li>
              )}
              {!total && <li className="none">No category matches “{q}”.</li>}
            </ul>
            {err && <p className="form-msg error">{err}</p>}
          </div>
        </>
      )}
    </div>
  );
}
