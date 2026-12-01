'use client';
// PROTOTYPE: helpers shared by the three variants (not layout).
import { useState } from 'react';
import { Draft, Tx, daysAgo, emptyDraft, iso, useStore } from './store';

export type Period = 'day' | 'week' | 'month';

export function rangeFor(period: Period, anchor: string): { from: string; to: string; label: string } {
  const d = new Date(anchor + 'T00:00:00');
  if (period === 'day') return { from: anchor, to: anchor, label: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) };
  if (period === 'week') {
    const s = new Date(d);
    s.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const e = new Date(s);
    e.setDate(s.getDate() + 6);
    const f = (x: Date) => x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    return { from: iso(s), to: iso(e), label: `${f(s)} to ${f(e)} ${e.getFullYear()}` };
  }
  const s = new Date(d.getFullYear(), d.getMonth(), 1);
  const e = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { from: iso(s), to: iso(e), label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) };
}

export function shiftAnchor(period: Period, anchor: string, dir: -1 | 1) {
  const d = new Date(anchor + 'T00:00:00');
  if (period === 'day') d.setDate(d.getDate() + dir);
  else if (period === 'week') d.setDate(d.getDate() + 7 * dir);
  else d.setMonth(d.getMonth() + dir);
  return iso(d);
}

export function usePeriod() {
  const [period, setPeriod] = useState<Period>('month');
  const [anchor, setAnchor] = useState(daysAgo(1)); // demo: open on the month that holds the sample data
  const { txs, nameOf } = useStore();
  const r = rangeFor(period, anchor);
  const rows = txs
    .filter((t) => t.date >= r.from && t.date <= r.to)
    .sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
  const real = rows.filter((t) => t.tag !== 'move');
  const income = real.filter((t) => t.kind === 'income' && t.tag !== 'transfer').reduce((a, t) => a + t.amount, 0);
  const expense = real.filter((t) => t.kind === 'expense' && t.tag !== 'transfer').reduce((a, t) => a + t.amount, 0);
  const perCat = new Map<string, { in: number; out: number }>();
  real.forEach((t) => {
    const k = t.categoryId as string;
    const v = perCat.get(k) ?? { in: 0, out: 0 };
    if (t.kind === 'income') v.in += t.amount; else v.out += t.amount;
    perCat.set(k, v);
  });
  const byCategory = [...perCat.entries()].map(([id, v]) => ({ id, name: nameOf(id), ...v })).sort((a, b) => b.in + b.out - (a.in + a.out));
  return {
    period, setPeriod, anchor, setAnchor, ...r, rows, income, expense, net: income - expense, byCategory,
    prev: () => setAnchor((a) => shiftAnchor(period, a, -1)),
    next: () => setAnchor((a) => shiftAnchor(period, a, 1)),
    today: () => setAnchor(iso(new Date())),
  };
}

export function useDraft(initialMode: Draft['mode'] = 'income') {
  const s = useStore();
  const [d, setD] = useState<Draft>(() => emptyDraft(s.categories, initialMode));
  const [msg, setMsg] = useState<{ kind: 'error' | 'warn' | 'ok'; text: string } | null>(null);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const submit = () => {
    const r = s.submit(d);
    if (r.error) { setMsg({ kind: 'error', text: r.error }); return false; }
    setMsg({ kind: r.warning ? 'warn' : 'ok', text: r.warning ?? 'Saved. It is already in the list.' });
    setD((x) => ({ ...emptyDraft(s.categories, x.mode), channel: x.channel, date: x.date, categoryId: x.categoryId, toCategoryId: x.toCategoryId }));
    return true;
  };
  return { d, set, submit, msg, clear: () => setMsg(null) };
}

export const digits = (v: string) => {
  const n = v.replace(/\D/g, '');
  return n ? parseInt(n, 10).toLocaleString('en-US') : '';
};

export function Reconcile({ className = '' }: { className?: string }) {
  const { cash, counted, setCounted } = useStore();
  const total = counted.bank + counted.petty;
  const diff = total - cash.system;
  return (
    <div className={`recon ${className}`}>
      <div className="recon-title">Cash check</div>
      <label>Bank counted<input inputMode="numeric" value={digits(String(counted.bank))} onChange={(e) => setCounted({ ...counted, bank: parseInt(e.target.value.replace(/\D/g, '') || '0', 10) })} /></label>
      <label>Petty cash counted<input inputMode="numeric" value={digits(String(counted.petty))} onChange={(e) => setCounted({ ...counted, petty: parseInt(e.target.value.replace(/\D/g, '') || '0', 10) })} /></label>
      <div className="recon-row"><span>System balance (all categories)</span><b>UGX {cash.system.toLocaleString('en-US')}</b></div>
      <div className="recon-row"><span>Total cash counted</span><b>UGX {total.toLocaleString('en-US')}</b></div>
      <div className={`recon-row ${diff === 0 ? 'ok' : 'bad'}`}>
        <span>{diff === 0 ? 'Books and cash agree' : diff < 0 ? 'Cash is short (uncaptured)' : 'Cash is over (uncaptured)'}</span>
        <b>UGX {Math.abs(diff).toLocaleString('en-US')}</b>
      </div>
    </div>
  );
}

export const chan = (c: 'bank' | 'petty') => (c === 'bank' ? 'Bank' : 'Petty cash');
export const who = (t: Tx) => t.person || t.note || '(no name)';
