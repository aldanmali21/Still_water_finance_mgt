'use client';
// Still Water church finances: phone-first app with a sidebar on desktop. Data lives in Supabase (see lib/store.tsx).
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CatKind, HistoryItem, Mode, Role, Tx, daysAgo, fmt, iso, useStore } from '@/lib/store';
import { Period, Reconcile, chan, compact, digits, num, usePeriod, useDraft, who } from '@/lib/shared';
import { ReportData, exportCsv, exportPdf, exportXlsx } from '@/lib/exports';
import { Area, BarChart, Donut, PALETTE } from './charts';
import { Combo } from './Combo';
import { Icon } from './Icons';

type Tab = 'home' | 'categories' | 'activity' | 'reports';
type Sheet = null | { kind: 'add'; categoryId?: string; mode?: Mode } | { kind: 'category'; id: string } | { kind: 'tx'; id: string };
type Theme = 'system' | 'light' | 'dark';

const ROLE_LABEL: Record<Role, string> = { treasurer: 'Treasurer', assistant: 'Assistant', viewer: 'Viewer' };
const OpenTx = createContext<(id: string) => void>(() => {});

const dayLabel = (d: string) => {
  if (d === iso(new Date())) return 'Today';
  if (d === daysAgo(1)) return 'Yesterday';
  return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
};
const when = (s: string) => new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function useSeries(categoryId?: string, from?: string, to?: string) {
  const { txs, categories } = useStore();
  return useMemo(() => {
    const signed = (t: Tx) => (t.kind === 'income' ? t.amount : -t.amount);
    const opening = categoryId ? categories.find((c) => c.id === categoryId)?.opening ?? 0 : categories.reduce((a, c) => a + c.opening, 0);
    const mine = txs.filter((t) => t.categoryId && (!categoryId || t.categoryId === categoryId));
    const start = from ?? daysAgo(29);
    const last = to ?? iso(new Date());
    const days: string[] = [];
    for (let d = new Date(start + 'T00:00:00'); iso(d) <= last; d.setDate(d.getDate() + 1)) days.push(iso(d));
    const every = Math.max(1, Math.ceil(days.length / 120)); // keep the line light on long ranges
    const pick = days.filter((_, i) => i % every === 0 || i === days.length - 1);
    const values = pick.map((day) => opening + mine.filter((t) => t.date <= day).reduce((a, t) => a + signed(t), 0));
    const labels = pick.map((day) => new Date(day + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: days.length > 300 ? '2-digit' : undefined }));
    return { values, labels };
  }, [txs, categories, categoryId, from, to]);
}

/* ---------- small pieces ---------- */
function CatAvatar({ name, size = 40 }: { name: string; size?: number }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const color = PALETTE[h % PALETTE.length];
  const letters = name.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '#';
  return <span className="avatar" style={{ width: size, height: size, background: `${color}22`, color, fontSize: size * 0.36 }}>{letters}</span>;
}

function TxItem({ t }: { t: Tx }) {
  const { nameOf } = useStore();
  const open = useContext(OpenTx);
  const title = t.tag === 'move' ? 'Moved between bank and petty cash' : nameOf(t.categoryId);
  return (
    <li className={t.fresh ? 'fresh' : ''}>
      <button className="tx" onClick={() => open(t.id)}>
        <span className={`tx-ic ${t.kind}`}><Icon name={t.tag === 'move' || t.tag === 'transfer' ? 'swap' : t.tag === 'split' ? 'split' : t.kind === 'income' ? 'down' : 'up'} size={18} /></span>
        <span className="tx-main">
          <b>{title}</b>
          <small>{t.tag === 'move' ? chan(t.channel) : `${who(t)} · ${chan(t.channel)}`}{t.tag && t.tag !== 'move' ? ` · ${t.tag}` : ''}</small>
        </span>
        <span className={`tx-amt ${t.kind}`}>{t.kind === 'income' ? '+' : '−'}{t.amount.toLocaleString('en-US')}</span>
      </button>
    </li>
  );
}

function Feed({ rows }: { rows: Tx[] }) {
  const days = [...new Set(rows.map((r) => r.date))];
  if (!rows.length) return <Empty icon="list" text="Nothing recorded here yet." />;
  return (
    <>
      {days.map((d) => (
        <section key={d}>
          <h4 className="day">{dayLabel(d)}</h4>
          <ul className="txs">{rows.filter((r) => r.date === d).map((t) => <TxItem key={t.id} t={t} />)}</ul>
        </section>
      ))}
    </>
  );
}

function Empty({ icon, text }: { icon: string; text: string }) {
  return <div className="empty"><span><Icon name={icon} size={22} /></span>{text}</div>;
}

function Bars({ items, tone }: { items: { id: string; name: string; value: number }[]; tone?: 'in' | 'out' }) {
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  if (!items.length) return <Empty icon="chart" text="Nothing to show yet." />;
  return (
    <ul className="hbars">
      {items.map((i, k) => (
        <li key={i.id}>
          <div><span>{i.name}</span><b>{i.value.toLocaleString('en-US')}</b></div>
          <i><u className={tone} style={{ width: `${(Math.abs(i.value) / max) * 100}%`, background: tone ? undefined : PALETTE[k % PALETTE.length] }} /></i>
        </li>
      ))}
    </ul>
  );
}

function Confirm({ title, body, label, busy, onYes, onNo }: { title: string; body: string; label: string; busy?: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div className="overlay top" onClick={onNo}>
      <div className="dialog" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <p>{body}</p>
        <div className="form-actions flat"><button className="btn ghost" onClick={onNo}>Keep it</button><button className="btn danger" onClick={onYes} disabled={busy}>{busy ? 'Deleting…' : label}</button></div>
      </div>
    </div>
  );
}

type P = ReturnType<typeof usePeriod>;
const PERIODS: [Period, string][] = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['all', 'All time'], ['custom', 'Custom']];
const monthStart = (back: number) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - back); return d; };

function RangeBar({ p }: { p: P }) {
  const presets: [string, () => [string, string]][] = [
    ['Last 7 days', () => [daysAgo(6), iso(new Date())]],
    ['Last 30 days', () => [daysAgo(29), iso(new Date())]],
    ['Last month', () => [iso(monthStart(1)), iso(new Date(new Date().getFullYear(), new Date().getMonth(), 0))]],
    ['Last 3 months', () => [iso(monthStart(2)), iso(new Date())]],
    ['This year', () => [`${new Date().getFullYear()}-01-01`, iso(new Date())]],
  ];
  return (
    <div className="rangebar">
      <div className="seg scroll">{PERIODS.map(([k, l]) => <button key={k} className={p.period === k ? 'on' : ''} onClick={() => p.setPeriod(k)}>{l}</button>)}</div>
      {p.stepable ? (
        <div className="stepper"><button className="icon-btn" onClick={p.prev} aria-label="Earlier"><Icon name="left" /></button><button className="stepper-l" onClick={p.today} title="Jump to today">{p.label}</button><button className="icon-btn" onClick={p.next} aria-label="Later"><Icon name="right" /></button></div>
      ) : p.period === 'custom' ? (
        <div className="custom">
          <label><span className="lbl">From</span><input type="date" value={p.customFrom} max={p.customTo} onChange={(e) => p.setCustomFrom(e.target.value)} /></label>
          <label><span className="lbl">To</span><input type="date" value={p.customTo} min={p.customFrom} onChange={(e) => p.setCustomTo(e.target.value)} /></label>
          <div className="presets">{presets.map(([l, f]) => <button key={l} className="chip sm" onClick={() => { const [a, b] = f(); p.setCustom(a, b); }}>{l}</button>)}</div>
        </div>
      ) : (
        <div className="stepper static"><span className="stepper-l">{p.label}</span></div>
      )}
    </div>
  );
}

/* ---------- Home ---------- */
function Home({ go, open }: { go: (t: Tab) => void; open: (s: Sheet) => void }) {
  const { cash, categories, balanceOf, txs, canAdd, role } = useStore();
  const series = useSeries();
  const from = daysAgo(29);
  const recent30 = txs.filter((t) => t.date >= from && !t.tag);
  const in30 = recent30.filter((t) => t.kind === 'income').reduce((a, t) => a + t.amount, 0);
  const out30 = recent30.filter((t) => t.kind === 'expense').reduce((a, t) => a + t.amount, 0);
  const top = categories.filter((c) => !c.archived).map((c) => ({ id: c.id, name: c.name, value: balanceOf(c.id) })).filter((c) => c.value !== 0).sort((a, b) => b.value - a.value).slice(0, 6);
  const feed = [...txs].sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1)).slice(0, 6);
  const h = new Date().getHours();
  return (
    <div className="home">
      <section className="hero">
        <p className="hero-hello">{h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, {ROLE_LABEL[role]}<span>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</span></p>
        <small>Total money held in all categories</small>
        <strong>{fmt(cash.system)}</strong>
        <div className="hero-chips">
          <span><Icon name="bank" size={16} />Bank <b>{cash.bank.toLocaleString('en-US')}</b></span>
          <span><Icon name="cash" size={16} />Petty cash <b>{cash.petty.toLocaleString('en-US')}</b></span>
        </div>
        {canAdd && <div className="hero-actions"><button className="btn light" onClick={() => open({ kind: 'add', mode: 'income' })}><Icon name="down" size={18} />Money in</button><button className="btn ghost-l" onClick={() => open({ kind: 'add', mode: 'expense' })}><Icon name="up" size={18} />Money out</button></div>}
      </section>
      <div className="tiles">
        <div className="tile in"><span className="tile-ic"><Icon name="down" size={18} /></span><small>In, last 30 days</small><b className="in-t">{fmt(in30)}</b></div>
        <div className="tile out"><span className="tile-ic"><Icon name="up" size={18} /></span><small>Out, last 30 days</small><b className="out-t">{fmt(out30)}</b></div>
      </div>
      <section className="card span2"><div className="card-title">Money held, last 30 days</div><Area values={series.values} labels={series.labels} /></section>
      <section className="card"><div className="card-title">Largest balances</div><Bars items={top} /></section>
      <section className="card">
        <div className="card-title">Happening now <span className="live"><i />live</span><button className="link" onClick={() => go('activity')}>See all</button></div>
        <ul className="txs">{feed.map((t) => <TxItem key={t.id} t={t} />)}</ul>
        {!feed.length && <Empty icon="list" text="No transactions yet. Tap Add to record the first one." />}
      </section>
    </div>
  );
}

/* ---------- Categories ---------- */
function Categories({ open }: { open: (s: Sheet) => void }) {
  const { categories, balanceOf, canAdd, addCategory, txs } = useStore();
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [view, setView] = useState<'all' | 'income' | 'expense'>('all');
  const from = daysAgo(29);
  const inView = (c: { kind: string }) => view === 'all' || c.kind === 'both' || c.kind === view;
  const list = categories.filter((c) => inView(c) && (showArchived || !c.archived) && c.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <div className="toolbar">
        <label className="search"><Icon name="search" size={18} /><input placeholder="Search categories" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="seg" role="group" aria-label="Show categories for">{([['all', 'All'], ['income', 'Income'], ['expense', 'Expenses']] as const).map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}</div>
        <label className="check"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Show archived</label>
      </div>
      {canAdd && (
        <form className="newcat" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const r = await addCategory(name, view === 'all' ? 'both' : view); setBusy(false); setErr(r.error ?? null); if (!r.error) setName(''); }}>
          <input placeholder={view === 'income' ? 'New income category' : view === 'expense' ? 'New expense category' : 'New category, e.g. Choir Uniforms'} value={name} onChange={(e) => setName(e.target.value)} aria-label="New category name" maxLength={80} />
          <button className="btn" disabled={busy}><Icon name="plus" size={18} />{busy ? 'Creating…' : 'Create'}</button>
          {err && <p className="form-msg error">{err}</p>}
        </form>
      )}
      <ul className="cats">
        {list.map((c) => {
          const b = balanceOf(c.id);
          const m = txs.filter((t) => t.categoryId === c.id && t.date >= from && !t.tag);
          const i = m.filter((t) => t.kind === 'income').reduce((a, t) => a + t.amount, 0);
          const o = m.filter((t) => t.kind === 'expense').reduce((a, t) => a + t.amount, 0);
          return (
            <li key={c.id} className={c.archived ? 'archived' : ''}>
              <button className="cat" onClick={() => open({ kind: 'category', id: c.id })}>
                <CatAvatar name={c.name} />
                <span className="cat-body">
                  <span className="cat-name">{c.name}{c.archived && <em>archived</em>}{view === 'all' && <em className={`kind ${c.kind}`}>{c.kind === 'both' ? 'in & out' : c.kind === 'income' ? 'income' : 'expense'}</em>}</span>
                  <small>{i || o ? <><span className="in-t">+{compact(i)}</span> <span className="out-t">−{compact(o)}</span> in 30 days</> : 'No activity in 30 days'}</small>
                </span>
                <strong className={b < 0 ? 'out-t' : ''}>{b.toLocaleString('en-US')}</strong>
              </button>
            </li>
          );
        })}
      </ul>
      {!list.length && <Empty icon="search" text={`No category matches “${q}”.`} />}
    </div>
  );
}

/* ---------- Activity ---------- */
function Activity() {
  const { nameOf } = useStore();
  const p = usePeriod('all');
  const [f, setF] = useState<'all' | 'income' | 'expense'>('all');
  const [q, setQ] = useState('');
  const rows = p.rows.filter((t) => {
    if (f !== 'all' && t.kind !== f) return false;
    const s = q.trim().toLowerCase();
    return !s || `${nameOf(t.categoryId)} ${t.person} ${t.note}`.toLowerCase().includes(s);
  });
  return (
    <div>
      <RangeBar p={p} />
      <div className="toolbar">
        <label className="search"><Icon name="search" size={18} /><input placeholder="Search name, note or category" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="seg">{([['all', 'All'], ['income', 'Money in'], ['expense', 'Money out']] as const).map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}</div>
        <span className="live"><i />live</span>
      </div>
      <p className="muted summary">{rows.length} {rows.length === 1 ? 'entry' : 'entries'} · in <b className="in-t">{fmt(p.income)}</b> · out <b className="out-t">{fmt(p.expense)}</b> for {p.period === 'all' ? 'everything recorded' : p.label}. Tap an entry to edit it.</p>
      <div className="card flush"><Feed rows={rows.slice(0, 200)} />{rows.length > 200 && <p className="empty">Showing the latest 200. Narrow the dates to see older ones.</p>}</div>
    </div>
  );
}

/* ---------- Reports ---------- */
function ExportMenu({ build }: { build: () => ReportData }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', out);
    return () => document.removeEventListener('pointerdown', out);
  }, [open]);
  const run = async (kind: 'xlsx' | 'pdf' | 'csv') => {
    setBusy(kind); setErr(null);
    try {
      const d = build();
      if (kind === 'csv') exportCsv(d); else if (kind === 'xlsx') await exportXlsx(d); else await exportPdf(d);
      setOpen(false);
    } catch (e) { setErr(e instanceof Error ? e.message : 'The export failed. Try again.'); }
    setBusy(null);
  };
  const items: ['xlsx' | 'pdf' | 'csv', string, string][] = [['xlsx', 'Excel workbook', '.xlsx · summary, categories, transactions'], ['pdf', 'PDF report', '.pdf · ready to print or share'], ['csv', 'CSV file', '.csv · plain transactions list']];
  return (
    <div className="export" ref={ref}>
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}><Icon name="download" size={18} />Export<Icon name="chev" size={16} /></button>
      {open && (
        <div className="menu" role="menu">
          {items.map(([k, l, s]) => <button key={k} role="menuitem" onClick={() => run(k)} disabled={!!busy}><b>{busy === k ? 'Preparing…' : l}</b><small>{s}</small></button>)}
          {err && <p className="form-msg error">{err}</p>}
        </div>
      )}
    </div>
  );
}

function Reports() {
  const p = usePeriod('month');
  const { nameOf, cash } = useStore();
  const spend = p.byCategory.filter((c) => c.out > 0).sort((a, b) => b.out - a.out).map((c) => ({ name: c.name, value: c.out }));
  const earn = p.byCategory.filter((c) => c.in > 0).sort((a, b) => b.in - a.in).map((c) => ({ id: c.id, name: c.name, value: c.in }));
  const build = (): ReportData => ({
    period: p.label, from: p.from, to: p.to, income: p.income, expense: p.expense, net: p.net, count: p.count,
    balances: { bank: cash.bank, petty: cash.petty, system: cash.system },
    byCategory: p.byCategory.map((c) => ({ name: c.name, in: c.in, out: c.out })),
    rows: p.rows.filter((t) => t.tag !== 'move').sort((a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1))
      .map((t) => ({ date: t.date, category: nameOf(t.categoryId), type: t.kind === 'income' ? 'In' : 'Out', amount: t.amount, channel: chan(t.channel), name: t.person, note: t.note })),
  });
  return (
    <div className="reports">
      <RangeBar p={p} />
      <div className="toolbar end"><span className="muted">{p.span} {p.span === 1 ? 'day' : 'days'} · {p.count} transactions</span><ExportMenu build={build} /></div>
      <div className="tiles four">
        <div className="tile in"><span className="tile-ic"><Icon name="down" size={18} /></span><small>Money in</small><b className="in-t">{fmt(p.income)}</b></div>
        <div className="tile out"><span className="tile-ic"><Icon name="up" size={18} /></span><small>Money out</small><b className="out-t">{fmt(p.expense)}</b></div>
        <div className="tile"><span className="tile-ic neutral"><Icon name="chart" size={18} /></span><small>Net</small><b className={p.net < 0 ? 'out-t' : ''}>{fmt(p.net)}</b></div>
        <div className="tile"><span className="tile-ic neutral"><Icon name="list" size={18} /></span><small>Transactions</small><b>{p.count}</b></div>
      </div>
      <div className="grid2">
        <section className="card span2"><div className="card-title">Money in and out</div><BarChart data={p.buckets} /></section>
        <section className="card"><div className="card-title">Where the money went</div><Donut data={spend} total={p.expense} /></section>
        <section className="card"><div className="card-title">Where money came from</div><Bars items={earn} tone="in" /></section>
        <section className="card span2">
          <div className="card-title">By category</div>
          <div className="table-wrap"><table className="table"><thead><tr><th>Category</th><th className="r">In</th><th className="r">Out</th></tr></thead><tbody>
            {[...p.byCategory].sort((a, b) => b.in + b.out - (a.in + a.out)).map((c) => <tr key={c.id}><td>{c.name}</td><td className="r in-t">{c.in ? c.in.toLocaleString('en-US') : '–'}</td><td className="r out-t">{c.out ? c.out.toLocaleString('en-US') : '–'}</td></tr>)}
            {!p.byCategory.length && <tr><td colSpan={3}><Empty icon="chart" text="No transactions in this period." /></td></tr>}
          </tbody></table></div>
        </section>
        <section className="card span2 flush"><div className="card-title pad">Transactions in this period</div><Feed rows={p.rows.slice(0, 200)} />{p.rows.length > 200 && <p className="empty">Showing the latest 200 of {p.rows.length}. Export for everything.</p>}</section>
        <Reconcile />
      </div>
    </div>
  );
}

/* ---------- Add sheet ---------- */
function AddSheet({ preset, close, toast }: { preset?: { categoryId?: string; mode?: Mode }; close: () => void; toast: (m: string) => void }) {
  const s = useStore();
  const { d, set, submit, msg, busy } = useDraft(preset?.mode ?? 'income', preset?.categoryId ? { categoryId: preset.categoryId } : {});
  const active = s.categories.filter((c) => !c.archived);
  const options = active.map((c) => ({ id: c.id, name: c.name, hint: compact(s.balanceOf(c.id)) }));
  const create = (apply: (id: string) => void) => async (n: string) => { const r = await s.addCategory(n); if (r.error) return r.error; apply(r.id as string); return null; };
  const names = [...new Set(s.txs.map((t) => t.person).filter(Boolean))];
  const amount = num(d.amount);
  const out = d.mode === 'expense' || (d.mode === 'transfer' && !d.moveChannel);
  const after = out && d.categoryId ? s.balanceOf(d.categoryId) - amount : null;
  const splitSum = d.splits.reduce((a, x) => a + num(x.amount), 0);
  const modes: [Mode, string, string][] = [['income', 'Money in', 'down'], ['expense', 'Money out', 'up'], ['split', 'Split', 'split'], ['transfer', 'Transfer', 'swap']];
  const save = async (again: boolean) => { if (await submit()) { toast('Saved. It is already in the list.'); if (!again) close(); } };
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); save(false); }}>
      <div className="modes">{modes.map(([m, l, ic]) => <button type="button" key={m} className={`${d.mode === m ? 'on' : ''} ${m}`} onClick={() => set({ mode: m })}><Icon name={ic} size={18} />{l}</button>)}</div>
      <label className="amount"><span className="lbl">{d.mode === 'split' ? 'Total deposit' : 'Amount'}</span><div><em>UGX</em><input inputMode="numeric" placeholder="0" value={digits(d.amount)} onChange={(e) => set({ amount: e.target.value })} autoFocus /></div></label>

      {d.mode === 'transfer' && <label className="check"><input type="checkbox" checked={d.moveChannel} onChange={(e) => set({ moveChannel: e.target.checked })} />Move cash between the bank and petty cash instead</label>}
      {(d.mode === 'income' || d.mode === 'expense' || (d.mode === 'transfer' && !d.moveChannel)) && (
        <Combo label={d.mode === 'transfer' ? 'From category' : 'Category'} value={d.categoryId} options={options} onChange={(id) => set({ categoryId: id })} onCreate={create((id) => set({ categoryId: id }))} />
      )}
      {d.mode === 'transfer' && !d.moveChannel && <Combo label="To category" value={d.toCategoryId} options={options} onChange={(id) => set({ toCategoryId: id })} onCreate={create((id) => set({ toCategoryId: id }))} />}
      {after !== null && amount > 0 && <p className={`hint ${after < 0 ? 'warn' : ''}`}>{after < 0 ? 'This will overdraw it: ' : 'After this it will hold '}<b>{fmt(after)}</b>{after < 0 && '. You can still save it.'}</p>}

      {d.mode === 'split' && (
        <div className="splits">
          <span className="lbl">Share it between</span>
          {d.splits.map((x, i) => (
            <div className="split-row" key={i}>
              <Combo label="" value={x.categoryId} options={options} onChange={(id) => set({ splits: d.splits.map((y, j) => (j === i ? { ...y, categoryId: id } : y)) })} onCreate={create((id) => set({ splits: d.splits.map((y, j) => (j === i ? { ...y, categoryId: id } : y)) }))} />
              <input inputMode="numeric" placeholder="Amount" aria-label="Part amount" value={digits(x.amount)} onChange={(e) => set({ splits: d.splits.map((y, j) => (j === i ? { ...y, amount: e.target.value } : y)) })} />
              {d.splits.length > 2 && <button type="button" className="icon-btn" aria-label="Remove line" onClick={() => set({ splits: d.splits.filter((_, j) => j !== i) })}><Icon name="x" size={16} /></button>}
            </div>
          ))}
          <div className="split-foot">
            <button type="button" className="link" onClick={() => set({ splits: [...d.splits, { categoryId: active[0]?.id ?? '', amount: '' }] })}>+ Add another category</button>
            <span className={amount - splitSum === 0 && amount > 0 ? 'in-t' : 'muted'}>{amount - splitSum === 0 && amount > 0 ? 'Adds up' : `${fmt(Math.abs(amount - splitSum))} ${amount - splitSum >= 0 ? 'left to share' : 'too much'}`}</span>
          </div>
        </div>
      )}

      <div className="field"><span className="lbl">{d.mode === 'transfer' && d.moveChannel ? 'Take it from' : 'Through'}</span>
        <div className="pair">{(['bank', 'petty'] as const).map((c) => <button type="button" key={c} className={d.channel === c ? 'on' : ''} onClick={() => set({ channel: c })}><Icon name={c === 'bank' ? 'bank' : 'cash'} size={18} />{chan(c)}</button>)}</div>
      </div>
      {d.mode !== 'transfer' && (
        <label className="field"><span className="lbl">{d.mode === 'expense' ? 'Paid to' : 'Received from'} (optional)</span>
          <input list="names" placeholder="e.g. Samina family" value={d.person} maxLength={120} onChange={(e) => set({ person: e.target.value })} /><datalist id="names">{names.map((n) => <option key={n} value={n} />)}</datalist></label>
      )}
      <label className="field"><span className="lbl">Note (optional)</span><input value={d.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} placeholder="What was it for?" /></label>
      <div className="field"><span className="lbl">Date</span>
        <div className="date-row"><button type="button" className={d.date === iso(new Date()) ? 'chip on' : 'chip'} onClick={() => set({ date: iso(new Date()) })}>Today</button><button type="button" className={d.date === daysAgo(1) ? 'chip on' : 'chip'} onClick={() => set({ date: daysAgo(1) })}>Yesterday</button><input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} aria-label="Date" /></div></div>

      {msg && <p className={`form-msg ${msg.kind}`}>{msg.text}</p>}
      <div className="form-actions"><button type="button" className="btn ghost" onClick={() => save(true)} disabled={busy}>Save and add another</button><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  );
}

/* ---------- Transaction sheet: view, edit, delete, history ---------- */
function TxSheet({ id, close, toast }: { id: string; close: () => void; toast: (m: string) => void }) {
  const s = useStore();
  const t = s.txs.find((x) => x.id === id);
  const [f, setF] = useState(() => ({ date: t?.date ?? iso(new Date()), categoryId: t?.categoryId ?? '', kind: t?.kind ?? ('income' as 'income' | 'expense'), amount: String(t?.amount ?? ''), channel: t?.channel ?? ('bank' as 'bank' | 'petty'), person: t?.person ?? '', note: t?.note ?? '' }));
  const [msg, setMsg] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [hist, setHist] = useState<HistoryItem[] | null>(null);
  const [ver, setVer] = useState(0);
  useEffect(() => { let on = true; s.history(id).then((h) => on && setHist(h)); return () => { on = false; }; }, [id, ver]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return <div><Empty icon="list" text="This transaction no longer exists. It may have been deleted on another device." /><button className="btn wide" onClick={close}>Close</button></div>;
  const tagged = !!t.tag;
  const canEdit = s.canAdd;
  const options = s.categories.filter((c) => !c.archived || c.id === f.categoryId).map((c) => ({ id: c.id, name: c.name, hint: compact(s.balanceOf(c.id)) }));
  const set = (p: Partial<typeof f>) => { setMsg(null); setF((x) => ({ ...x, ...p })); };
  const save = async () => {
    setBusy(true);
    const r = await s.updateTx(id, { date: f.date, categoryId: f.categoryId || null, kind: f.kind, amount: num(f.amount), channel: f.channel, person: f.person, note: f.note });
    setBusy(false);
    if (r.error) setMsg({ kind: 'error', text: r.error }); else { setMsg({ kind: 'ok', text: 'Changes saved.' }); setVer((v) => v + 1); toast('Changes saved.'); }
  };
  const del = async () => {
    setBusy(true);
    const r = await s.deleteTx(id);
    setBusy(false); setAsk(false);
    if (r.error) setMsg({ kind: 'error', text: r.error }); else { toast('Deleted.'); close(); }
  };
  const who2 = (a: string | null) => (a && a in ROLE_LABEL ? ROLE_LABEL[a as Role] : 'Someone');
  return (
    <div className="form">
      <div className="tx-hero"><small>{t.kind === 'income' ? 'Money in' : 'Money out'}{t.tag ? ` · part of a ${t.tag === 'move' ? 'cash move' : t.tag}` : ''}</small><strong className={t.kind === 'income' ? 'in-t' : 'out-t'}>{t.kind === 'income' ? '+' : '−'}{fmt(t.amount)}</strong><span>{t.tag === 'move' ? 'Bank and petty cash' : s.nameOf(t.categoryId)} · {chan(t.channel)}</span></div>
      {tagged && canEdit && <p className="hint">This entry belongs to a {t.tag === 'move' ? 'cash move' : t.tag}. You can change its date, name and note here. To change amounts or categories, delete it and enter it again.</p>}
      {!canEdit && <p className="hint">You are viewing as a Viewer, so this is read-only.</p>}
      <fieldset disabled={!canEdit || busy} className="plain-set">
        <div className="pair kinds">{(['income', 'expense'] as const).map((k) => <button type="button" key={k} disabled={tagged} className={f.kind === k ? `on ${k}` : ''} onClick={() => set({ kind: k })}><Icon name={k === 'income' ? 'down' : 'up'} size={18} />{k === 'income' ? 'Money in' : 'Money out'}</button>)}</div>
        <label className="amount"><span className="lbl">Amount</span><div><em>UGX</em><input inputMode="numeric" value={digits(f.amount)} disabled={tagged} onChange={(e) => set({ amount: e.target.value })} /></div></label>
        {t.categoryId !== null && <Combo label="Category" value={f.categoryId} options={options} onChange={(cid) => set({ categoryId: cid })} />}
        <div className="field"><span className="lbl">Through</span><div className="pair">{(['bank', 'petty'] as const).map((c) => <button type="button" key={c} disabled={t.tag === 'move'} className={f.channel === c ? 'on' : ''} onClick={() => set({ channel: c })}><Icon name={c === 'bank' ? 'bank' : 'cash'} size={18} />{chan(c)}</button>)}</div></div>
        <label className="field"><span className="lbl">{f.kind === 'expense' ? 'Paid to' : 'Received from'}</span><input value={f.person} maxLength={120} onChange={(e) => set({ person: e.target.value })} /></label>
        <label className="field"><span className="lbl">Note</span><input value={f.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} /></label>
        <label className="field"><span className="lbl">Date</span><input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} /></label>
      </fieldset>
      {msg && <p className={`form-msg ${msg.kind}`}>{msg.text}</p>}
      {canEdit && <div className="form-actions flat">{s.canDelete ? <button type="button" className="btn ghost danger-t" onClick={() => setAsk(true)} disabled={busy}><Icon name="trash" size={18} />Delete</button> : <span />}<button className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div>}
      {canEdit && !s.canDelete && <p className="muted">Only the Treasurer can delete a transaction.</p>}
      <div className="card inner"><div className="card-title">History</div>
        {hist === null ? <p className="muted">Loading…</p> : hist.length === 0 ? <p className="muted">No changes recorded yet. Entries added before history started show nothing here.</p> : (
          <ul className="history">{hist.map((h) => <li key={h.id}><b>{h.action === 'INSERT' ? 'Added' : h.action === 'DELETE' ? 'Deleted' : 'Edited'} by {who2(h.actor)}</b><small>{when(h.at)}</small>{h.changes.map((c) => <span key={c}>{c}</span>)}</li>)}</ul>
        )}
      </div>
      {ask && <Confirm title="Delete this transaction?" body={tagged ? `It is part of a ${t.tag === 'move' ? 'cash move' : t.tag}, so every part of it will be deleted together. Balances change straight away.` : 'It will be removed and the balances will change straight away. This cannot be undone.'} label="Yes, delete" busy={busy} onYes={del} onNo={() => setAsk(false)} />}
    </div>
  );
}

/* ---------- Category sheet: chart, entries, manage ---------- */
function CategoryPage({ id, open, close, toast }: { id: string; open: (s: Sheet) => void; close: () => void; toast: (m: string) => void }) {
  const s = useStore();
  const c = s.categories.find((x) => x.id === id);
  const p = usePeriod('all');
  const [q, setQ] = useState('');
  const [f, setF] = useState<'all' | 'income' | 'expense'>('all');
  const series = useSeries(id, p.from, p.to);
  const [name, setName] = useState(c?.name ?? '');
  const [opening, setOpening] = useState(String(c?.opening ?? 0));
  const [kind, setKind] = useState<CatKind>(c?.kind ?? 'both');
  const [msg, setMsg] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  if (!c) return <Empty icon="grid" text="This category no longer exists." />;
  const mine = p.rows.filter((t) => t.categoryId === id);
  const needle = q.trim().toLowerCase();
  const rows = mine.filter((t) => (f === 'all' || t.kind === f) && (!needle || `${t.person} ${t.note} ${t.amount} ${t.date}`.toLowerCase().includes(needle)));
  const used = s.txs.some((t) => t.categoryId === id);
  const cin = mine.filter((t) => t.kind === 'income' && !t.tag).reduce((a, t) => a + t.amount, 0);
  const cout = mine.filter((t) => t.kind === 'expense' && !t.tag).reduce((a, t) => a + t.amount, 0);
  const done = (r: { error?: string }, ok: string) => { setBusy(false); if (r.error) setMsg({ kind: 'error', text: r.error }); else { setMsg({ kind: 'ok', text: ok }); toast(ok); } };
  return (
    <div className="cat-page">
      <button className="link back" onClick={close}><Icon name="left" size={18} />All categories</button>
      <div className="cat-hero"><CatAvatar name={c.name} size={52} /><div><h2 className="cat-title">{c.name}</h2><small>Balance</small><strong className={s.balanceOf(id) < 0 ? 'out-t' : ''}>{fmt(s.balanceOf(id))}</strong>{c.archived && <em>Archived: keeps its history, takes no new entries.</em>}</div></div>
      {s.canAdd && !c.archived && <div className="hero-actions dark"><button className="btn" onClick={() => open({ kind: 'add', categoryId: id, mode: 'income' })}><Icon name="down" size={18} />Money in</button><button className="btn ghost" onClick={() => open({ kind: 'add', categoryId: id, mode: 'expense' })}><Icon name="up" size={18} />Money out</button></div>}
      <RangeBar p={p} />
      <div className="tiles"><div className="tile in"><small>In, this range</small><b className="in-t">{fmt(cin)}</b></div><div className="tile out"><small>Out, this range</small><b className="out-t">{fmt(cout)}</b></div></div>
      <div className="card inner"><div className="card-title">Balance over this range</div><Area values={series.values} labels={series.labels} /></div>
      <div className="card inner flush">
        <div className="card-title pad">Transactions ({rows.length}{rows.length !== mine.length ? ` of ${mine.length}` : ''}) <span className="live"><i />live</span></div>
        <div className="toolbar pad">
          <label className="search"><Icon name="search" size={18} /><input placeholder="Search name, note or amount" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="seg">{([['all', 'All'], ['income', 'Money in'], ['expense', 'Money out']] as const).map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}</div>
        </div>
        <Feed rows={rows.slice(0, 300)} />
        {!rows.length && <Empty icon="search" text={mine.length ? 'No transactions match this search and period.' : 'No transactions in this period.'} />}
      </div>
      {s.canManage ? (
        <details className="card inner manage">
          <summary>Manage this category</summary>
          <label className="field"><span className="lbl">Name</span><input value={name} maxLength={80} onChange={(e) => { setMsg(null); setName(e.target.value); }} /></label>
          <label className="field"><span className="lbl">Opening balance (UGX)</span><input inputMode="numeric" value={opening.startsWith('-') ? opening : digits(opening)} onChange={(e) => { setMsg(null); setOpening(e.target.value.replace(/[^\d-]/g, '')); }} /></label>
          <label className="field"><span className="lbl">Shown under</span><select value={kind} onChange={(e) => { setMsg(null); setKind(e.target.value as CatKind); }}><option value="both">Income and expenses</option><option value="income">Income only</option><option value="expense">Expenses only</option></select></label>
          <button className="btn wide" disabled={busy} onClick={async () => { setBusy(true); done(await s.updateCategory(id, { name, kind, opening: parseInt(opening || '0', 10) || 0 }), 'Category saved.'); }}>{busy ? 'Saving…' : 'Save changes'}</button>
          {msg && <p className={`form-msg ${msg.kind}`}>{msg.text}</p>}
          <div className="manage-row">
            <button className="btn ghost" disabled={busy} onClick={async () => { setBusy(true); const r = await s.updateCategory(id, { archived: !c.archived }); done(r, c.archived ? 'Category is back.' : 'Category archived.'); if (!r.error && !c.archived) close(); }}>{c.archived ? 'Bring it back' : 'Archive'}</button>
            <button className="btn ghost danger-t" disabled={busy || used} onClick={() => setAsk(true)} title={used ? 'It has transactions, so archive it instead.' : ''}><Icon name="trash" size={18} />Delete</button>
          </div>
          {used && <p className="muted">A category with transactions cannot be deleted. Archive it to hide it while keeping its history.</p>}
        </details>
      ) : (
        <p className="muted pad-top">Only the Treasurer can rename, archive or delete categories.</p>
      )}
      {ask && <Confirm title={`Delete “${c.name}”?`} body="It has no transactions, so nothing else changes. This cannot be undone." label="Yes, delete" busy={busy} onYes={async () => { setBusy(true); const r = await s.deleteCategory(id); setBusy(false); setAsk(false); if (r.error) setMsg({ kind: 'error', text: r.error }); else { toast('Category deleted.'); close(); } }} onNo={() => setAsk(false)} />}
    </div>
  );
}

/* ---------- Shell ---------- */
const NAV: [Tab, string, string][] = [['home', 'Home', 'home'], ['categories', 'Categories', 'grid'], ['activity', 'Activity', 'list'], ['reports', 'Reports', 'chart']];
const TITLE: Record<Tab, string> = { home: 'Overview', categories: 'Categories', activity: 'Activity', reports: 'Reports' };

function useTheme() {
  const [theme, setTheme] = useState<Theme>('system');
  useEffect(() => { try { const t = localStorage.getItem('sw-theme'); if (t === 'light' || t === 'dark') setTheme(t); } catch {} }, []);
  const choose = (t: Theme) => {
    setTheme(t);
    if (t === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
    try { if (t === 'system') localStorage.removeItem('sw-theme'); else localStorage.setItem('sw-theme', t); } catch {}
  };
  return [theme, choose] as const;
}

function ThemeSwitch({ theme, choose, compact: small }: { theme: Theme; choose: (t: Theme) => void; compact?: boolean }) {
  const opts: [Theme, string, string][] = [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'Auto', 'monitor']];
  if (small) {
    const next: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
    const cur = opts.find((o) => o[0] === theme)!;
    return <button className="icon-btn theme-btn" onClick={() => choose(next[theme])} aria-label={`Theme: ${cur[1]}. Tap to change.`} title={`Theme: ${cur[1]}`}><Icon name={cur[2]} size={20} /></button>;
  }
  return <div className="seg theme" role="group" aria-label="Theme">{opts.map(([k, l, ic]) => <button key={k} className={theme === k ? 'on' : ''} onClick={() => choose(k)} aria-label={l} title={l}><Icon name={ic} size={16} />{l}</button>)}</div>;
}

function RoleBox({ role, setRole, compact: small }: { role: Role; setRole: (r: Role) => void; compact?: boolean }) {
  return (
    <label className={`role ${small ? 'compact' : ''}`}>
      {!small && <small>Demo: switch role (no sign-in yet)</small>}
      <select value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="Demo role">
        <option value="treasurer">Treasurer</option><option value="assistant">Assistant</option><option value="viewer">Viewer</option>
      </select>
    </label>
  );
}

export function App() {
  const { role, setRole, canAdd, categories, loading, loadError, reload } = useStore();
  const [theme, chooseTheme] = useTheme();
  const [tab, setTab] = useState<Tab>('home');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [catId, setCatId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toast = (m: string) => { setToastMsg(m); setTimeout(() => setToastMsg(null), 2600); };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement).closest('.combo')) setSheet(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  useEffect(() => { document.body.style.overflow = sheet ? 'hidden' : ''; }, [sheet]);
  const openAdd = () => setSheet({ kind: 'add' });
  const setSheetOrPage = (x: Sheet) => { if (x?.kind === 'category') { setCatId(x.id); setSheet(null); setTab('categories'); window.scrollTo(0, 0); } else setSheet(x); };
  const goTab = (t: Tab) => { setCatId(null); setTab(t); };

  if (loading) return <div className="splash"><span className="logo big">SW</span><p>Opening the books…</p></div>;
  if (loadError && !categories.length) return (
    <div className="splash"><span className="logo big">SW</span><h2>Could not load the finances</h2><p>{loadError}</p><button className="btn" onClick={() => reload()}>Try again</button></div>
  );
  return (
    <OpenTx.Provider value={(id) => setSheet({ kind: 'tx', id })}>
      <div className="shell">
        <aside className="side">
          <div className="brand"><span className="logo">SW</span><div><b>Still Water</b><small>SDA Church finances</small></div></div>
          <nav>{NAV.map(([k, l, ic]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => goTab(k)}><Icon name={ic} />{l}</button>)}</nav>
          {canAdd && <button className="btn wide" onClick={openAdd}><Icon name="plus" size={18} />Add transaction</button>}
          <div className="side-foot"><ThemeSwitch theme={theme} choose={chooseTheme} /><RoleBox role={role} setRole={setRole} /></div>
        </aside>
        <div className="main">
          <header className="top">
            <div className="top-brand"><span className="logo">SW</span><b>Still Water</b></div>
            <h1>{tab === 'categories' && catId ? categories.find((c) => c.id === catId)?.name ?? 'Category' : TITLE[tab]}</h1>
            <div className="top-right"><span className="mobile-only"><ThemeSwitch theme={theme} choose={chooseTheme} compact /></span><RoleBox role={role} setRole={setRole} compact />{canAdd && <button className="btn desk-only" onClick={openAdd}><Icon name="plus" size={18} />Add</button>}</div>
          </header>
          {loadError && <p className="banner warn">Could not refresh: {loadError} <button className="link" onClick={() => reload()}>Try again</button></p>}
          {!canAdd && <p className="banner">You are viewing as a Viewer, so you can look but not add or change anything.</p>}
          <main key={tab}>
            {tab === 'home' && <Home go={goTab} open={setSheetOrPage} />}
            {tab === 'categories' && (catId ? <CategoryPage key={catId} id={catId} open={setSheetOrPage} close={() => setCatId(null)} toast={toast} /> : <Categories open={setSheetOrPage} />)}
            {tab === 'activity' && <Activity />}
            {tab === 'reports' && <Reports />}
          </main>
        </div>
        <nav className="tabs">
          {NAV.slice(0, 2).map(([k, l, ic]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => goTab(k)}><Icon name={ic} /><span>{l}</span></button>)}
          <span className="fab-slot">{canAdd && <><button className="fab" onClick={openAdd} aria-label="Add transaction"><Icon name="plus" size={30} /></button><span className="fab-label">Add</span></>}</span>
          {NAV.slice(2).map(([k, l, ic]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => goTab(k)}><Icon name={ic} /><span>{l}</span></button>)}
        </nav>
        {sheet && (
          <div className="overlay" onClick={() => setSheet(null)}>
            <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-head"><h2>{sheet.kind === 'add' ? 'Add a transaction' : 'Transaction'}</h2><button className="icon-btn" onClick={() => setSheet(null)} aria-label="Close"><Icon name="x" /></button></div>
              <div className="sheet-body">
                {sheet.kind === 'add' && <AddSheet key={`${sheet.categoryId}-${sheet.mode}`} preset={sheet} close={() => setSheet(null)} toast={toast} />}
                {sheet.kind === 'tx' && <TxSheet key={sheet.id} id={sheet.id} close={() => setSheet(null)} toast={toast} />}
              </div>
            </div>
          </div>
        )}
        {toastMsg && <div className="toast" role="status"><Icon name="check" size={18} />{toastMsg}</div>}
      </div>
    </OpenTx.Provider>
  );
}
