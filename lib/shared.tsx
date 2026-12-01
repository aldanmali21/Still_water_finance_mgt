'use client';
// PROTOTYPE: period + draft hooks, cash check, CSV export.
import { useState } from 'react';
import { Draft, Tx, daysAgo, emptyDraft, iso, useStore } from './store';

export type Period = 'day' | 'week' | 'month' | 'year' | 'all' | 'custom';
export type Bucket = { label: string; sub: string; in: number; out: number };

const short = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000);

export function rangeFor(period: 'day' | 'week' | 'month' | 'year', anchor: string): { from: string; to: string; label: string } {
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
  if (period === 'year') return { from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-12-31`, label: String(d.getFullYear()) };
  const s = new Date(d.getFullYear(), d.getMonth(), 1);
  const e = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { from: iso(s), to: iso(e), label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) };
}

export function shiftAnchor(period: 'day' | 'week' | 'month' | 'year', anchor: string, dir: -1 | 1) {
  const d = new Date(anchor + 'T00:00:00');
  if (period === 'day') d.setDate(d.getDate() + dir);
  else if (period === 'week') d.setDate(d.getDate() + 7 * dir);
  else if (period === 'year') d.setFullYear(d.getFullYear() + dir);
  else d.setMonth(d.getMonth() + dir);
  return iso(d);
}

const COUNTED = (t: Tx) => t.tag !== 'move' && t.tag !== 'transfer';

export function usePeriod(initial: Period = 'month') {
  const [period, setPeriod] = useState<Period>(initial);
  const [anchor, setAnchor] = useState(daysAgo(1)); // demo: open on the month that holds the sample data
  const [customFrom, setCustomFrom] = useState(daysAgo(13));
  const [customTo, setCustomTo] = useState(iso(new Date()));
  const { txs, nameOf } = useStore();
  const todayIso = iso(new Date());
  const earliest = txs.reduce((m, t) => (t.date < m ? t.date : m), todayIso);
  const latest = txs.reduce((m, t) => (t.date > m ? t.date : m), todayIso);

  let r: { from: string; to: string; label: string };
  if (period === 'all') r = { from: earliest, to: latest, label: `All records: ${short(earliest)} to ${short(latest)}` };
  else if (period === 'custom') {
    const [f, t] = customFrom <= customTo ? [customFrom, customTo] : [customTo, customFrom];
    r = { from: f, to: t, label: `${short(f)} to ${short(t)}` };
  } else r = rangeFor(period, anchor);

  const rows = txs
    .filter((t) => t.date >= r.from && t.date <= r.to)
    .sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
  const real = rows.filter((t) => t.tag !== 'move');
  const flow = rows.filter(COUNTED);
  const sum = (list: Tx[], k: 'income' | 'expense') => list.filter((t) => t.kind === k).reduce((a, t) => a + t.amount, 0);
  const income = sum(flow, 'income');
  const expense = sum(flow, 'expense');
  const perCat = new Map<string, { in: number; out: number }>();
  real.forEach((t) => {
    const k = t.categoryId as string;
    const v = perCat.get(k) ?? { in: 0, out: 0 };
    if (t.kind === 'income') v.in += t.amount; else v.out += t.amount;
    perCat.set(k, v);
  });
  const byCategory = [...perCat.entries()].map(([id, v]) => ({ id, name: nameOf(id), ...v }));

  const span = daysBetween(r.from, r.to) + 1;
  const buckets: Bucket[] = [];
  if (period === 'day' || span <= 1) {
    buckets.push({ label: new Date(r.from + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), sub: short(r.from), in: income, out: expense });
  } else if (span <= 62) {
    for (let d = new Date(r.from + 'T00:00:00'); iso(d) <= r.to; d.setDate(d.getDate() + 1)) {
      const key = iso(d);
      const day = flow.filter((t) => t.date === key);
      buckets.push({
        label: period === 'week' ? d.toLocaleDateString('en-GB', { weekday: 'short' }) : span > 31 ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : String(d.getDate()),
        sub: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
        in: sum(day.filter((t) => t.kind === 'income'), 'income'), out: sum(day.filter((t) => t.kind === 'expense'), 'expense'),
      });
    }
  } else {
    for (let d = new Date(r.from.slice(0, 7) + '-01T00:00:00'); iso(d) <= r.to; d.setMonth(d.getMonth() + 1)) {
      const key = iso(d).slice(0, 7);
      const mo = flow.filter((t) => t.date.startsWith(key));
      buckets.push({
        label: d.toLocaleDateString('en-GB', { month: 'short' }) + (d.getMonth() === 0 || buckets.length === 0 ? ` ${String(d.getFullYear()).slice(2)}` : ''),
        sub: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
        in: sum(mo, 'income'), out: sum(mo, 'expense'),
      });
    }
  }
  const stepable = period === 'day' || period === 'week' || period === 'month' || period === 'year';
  return {
    period, setPeriod, anchor, setAnchor, ...r, rows, income, expense, net: income - expense, byCategory, buckets,
    count: flow.length, stepable, customFrom, customTo, setCustomFrom, setCustomTo, earliest, span,
    setCustom: (f: string, t: string) => { setCustomFrom(f); setCustomTo(t); setPeriod('custom'); },
    prev: () => stepable && setAnchor((a) => shiftAnchor(period as 'day' | 'week' | 'month' | 'year', a, -1)),
    next: () => stepable && setAnchor((a) => shiftAnchor(period as 'day' | 'week' | 'month' | 'year', a, 1)),
    today: () => setAnchor(iso(new Date())),
  };
}

export function useDraft(initialMode: Draft['mode'] = 'income', initial: Partial<Draft> = {}) {
  const s = useStore();
  const [d, setD] = useState<Draft>(() => ({ ...emptyDraft(s.categories, initialMode), ...initial }));
  const [msg, setMsg] = useState<{ kind: 'error' | 'warn' | 'ok'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Draft>) => { setMsg(null); setD((x) => ({ ...x, ...p })); };
  const submit = async () => {
    if (busy) return false;
    setBusy(true);
    const r = await s.submit(d);
    setBusy(false);
    if (r.error) { setMsg({ kind: 'error', text: r.error }); return false; }
    setMsg({ kind: r.warning ? 'warn' : 'ok', text: r.warning ?? 'Saved.' });
    setD((x) => ({ ...emptyDraft(s.categories, x.mode), channel: x.channel, date: x.date, categoryId: x.categoryId, toCategoryId: x.toCategoryId }));
    return true;
  };
  return { d, set, submit, msg, busy, clear: () => setMsg(null) };
}

export const digits = (v: string) => {
  const n = v.replace(/\D/g, '');
  return n ? parseInt(n, 10).toLocaleString('en-US') : '';
};
export const num = (v: string) => parseInt(v.replace(/\D/g, '') || '0', 10);
export const compact = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(1).replace(/\.0$/, '')}M` : a >= 1e3 ? `${Math.round(a / 1e3)}K` : String(a);
  return n < 0 ? `-${s}` : s;
};
export const chan = (c: 'bank' | 'petty') => (c === 'bank' ? 'Bank' : 'Petty cash');
export const who = (t: Tx) => t.person || t.note || 'No name';

export function csvOf(rows: Tx[], nameOf: (id: string | null) => string) {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const head = ['Date', 'Category', 'Type', 'Amount (UGX)', 'Cash', 'Name', 'Note'];
  const lines = rows.map((t) => [t.date, nameOf(t.categoryId), t.kind === 'income' ? 'In' : 'Out', String(t.amount), chan(t.channel), t.person, t.note].map(esc).join(','));
  return [head.map(esc).join(','), ...lines].join('\n');
}

export function Reconcile() {
  const { cash, counted, setCounted } = useStore();
  const total = counted.bank + counted.petty;
  const diff = total - cash.system;
  return (
    <div className="card recon">
      <div className="card-title">Cash check</div>
      <p className="muted">Count the money, type it in, and the app tells you if it matches the books.</p>
      <div className="recon-grid">
        <label>Bank counted<input inputMode="numeric" value={digits(String(counted.bank))} onChange={(e) => setCounted({ ...counted, bank: num(e.target.value) })} /></label>
        <label>Petty cash counted<input inputMode="numeric" value={digits(String(counted.petty))} onChange={(e) => setCounted({ ...counted, petty: num(e.target.value) })} /></label>
      </div>
      <div className="recon-row"><span>Books say</span><b>UGX {cash.system.toLocaleString('en-US')}</b></div>
      <div className="recon-row"><span>Cash counted</span><b>UGX {total.toLocaleString('en-US')}</b></div>
      <div className={`recon-result ${diff === 0 ? 'ok' : 'bad'}`}>
        {diff === 0 ? 'Books and cash agree.' : `${diff < 0 ? 'Cash is short' : 'Cash is over'} by UGX ${Math.abs(diff).toLocaleString('en-US')} (not captured in the books).`}
      </div>
    </div>
  );
}
