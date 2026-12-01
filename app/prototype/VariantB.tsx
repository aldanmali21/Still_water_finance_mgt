'use client';
// PROTOTYPE variant B: dashboard cockpit. Wide layout: KPI band, categories table, live feed, always-docked entry panel.
import { useState } from 'react';
import { Mode, fmt, useStore } from './store';
import { Reconcile, chan, digits, usePeriod, useDraft, who } from './shared';

function Entry() {
  const { categories, canAdd } = useStore();
  const { d, set, submit, msg } = useDraft();
  const active = categories.filter((c) => !c.archived);
  if (!canAdd) return <aside className="b-entry"><h3>Add a transaction</h3><p className="b-muted">You are a Viewer, so entry is switched off.</p></aside>;
  const modes: [Mode, string][] = [['income', 'In'], ['expense', 'Out'], ['split', 'Split'], ['transfer', 'Move']];
  const Cat = ({ value, on }: { value: string; on: (v: string) => void }) => (
    <select value={value} onChange={(e) => on(e.target.value)}>{active.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
  );
  return (
    <aside className="b-entry">
      <h3>Add a transaction</h3>
      <div className="b-seg">{modes.map(([m, l]) => <button key={m} className={`${d.mode === m ? 'on' : ''} ${m}`} onClick={() => set({ mode: m })}>{l}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <input className="b-amount" inputMode="numeric" placeholder="UGX 0" value={digits(d.amount)} onChange={(e) => set({ amount: e.target.value })} />
        {d.mode === 'transfer' && <label className="b-row"><input type="checkbox" checked={d.moveChannel} onChange={(e) => set({ moveChannel: e.target.checked })} /> Bank ⇄ petty cash instead</label>}
        {d.mode !== 'split' && !(d.mode === 'transfer' && d.moveChannel) && <Cat value={d.categoryId} on={(v) => set({ categoryId: v })} />}
        {d.mode === 'transfer' && !d.moveChannel && <><span className="b-muted">into</span><Cat value={d.toCategoryId} on={(v) => set({ toCategoryId: v })} /></>}
        {d.mode === 'split' && d.splits.map((s, i) => (
          <div className="b-split" key={i}>
            <Cat value={s.categoryId} on={(v) => set({ splits: d.splits.map((x, j) => (j === i ? { ...x, categoryId: v } : x)) })} />
            <input inputMode="numeric" placeholder="UGX" value={digits(s.amount)} onChange={(e) => set({ splits: d.splits.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)) })} />
          </div>
        ))}
        {d.mode === 'split' && <button type="button" className="b-ghost" onClick={() => set({ splits: [...d.splits, { categoryId: active[0]?.id ?? '', amount: '' }] })}>+ add a part</button>}
        <div className="b-two">
          <select value={d.channel} onChange={(e) => set({ channel: e.target.value as 'bank' | 'petty' })}><option value="bank">Bank</option><option value="petty">Petty cash</option></select>
          <input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} />
        </div>
        {d.mode !== 'transfer' && <input placeholder={d.mode === 'expense' ? 'Paid to' : 'From (e.g. Samina family)'} value={d.person} onChange={(e) => set({ person: e.target.value })} />}
        <input placeholder="Note" value={d.note} onChange={(e) => set({ note: e.target.value })} />
        {msg && <p className={`b-msg ${msg.kind}`}>{msg.text}</p>}
        <button className="b-save">Record</button>
      </form>
    </aside>
  );
}

function Overview() {
  const { categories, balanceOf, cash, txs, nameOf, canAdd, addCategory, toggleArchive } = useStore();
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const list = categories.filter((c) => showArchived || !c.archived);
  const max = Math.max(1, ...list.map((c) => Math.abs(balanceOf(c.id))));
  const feed = [...txs].sort((a, b) => b.at - a.at).slice(0, 14);
  return (
    <div className="b-grid">
      <section className="b-card">
        <div className="b-head">
          <h3>Categories</h3>
          <label className="b-muted"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> show archived</label>
        </div>
        {canAdd && (
          <form className="b-new" onSubmit={(e) => { e.preventDefault(); const r = addCategory(name); setErr(r); if (!r) setName(''); }}>
            <input placeholder="Create a new category" value={name} onChange={(e) => setName(e.target.value)} /><button>Create</button>
          </form>
        )}
        {err && <p className="b-msg error">{err}</p>}
        <table className="b-table"><tbody>
          {list.map((c) => {
            const b = balanceOf(c.id);
            return (
              <tr key={c.id} className={c.archived ? 'archived' : ''}>
                <td>{c.name}</td>
                <td className="bar"><i style={{ width: `${(Math.abs(b) / max) * 100}%` }} className={b < 0 ? 'neg' : ''} /></td>
                <td className={`num ${b < 0 ? 'neg' : ''}`}>{b.toLocaleString('en-US')}</td>
                <td>{canAdd && <button className="b-ghost" onClick={() => toggleArchive(c.id)}>{c.archived ? 'restore' : 'archive'}</button>}</td>
              </tr>
            );
          })}
        </tbody></table>
      </section>
      <section className="b-card">
        <div className="b-head"><h3>Live activity</h3><span className="b-dot" /></div>
        <ul className="b-feed">
          {feed.map((t) => (
            <li key={t.id} className={t.fresh ? 'fresh' : ''}>
              <span className={`b-pill ${t.kind}`}>{t.kind === 'income' ? 'IN' : 'OUT'}</span>
              <div><b>{t.tag === 'move' ? t.note : nameOf(t.categoryId)}</b><small>{t.date} · {who(t)} · {chan(t.channel)}{t.tag ? ` · ${t.tag}` : ''}</small></div>
              <span className={`num ${t.kind}`}>{t.amount.toLocaleString('en-US')}</span>
            </li>
          ))}
        </ul>
        <span className="b-muted">Showing the last 14. Open Reports for a day, week or month.</span>
      </section>
      <span hidden>{cash.bank}</span>
    </div>
  );
}

function ReportsView() {
  const { nameOf } = useStore();
  const p = usePeriod();
  const byDay = new Map<string, { in: number; out: number }>();
  p.rows.filter((t) => t.tag !== 'move' && t.tag !== 'transfer').forEach((t) => {
    const v = byDay.get(t.date) ?? { in: 0, out: 0 };
    if (t.kind === 'income') v.in += t.amount; else v.out += t.amount;
    byDay.set(t.date, v);
  });
  const days = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const max = Math.max(1, ...days.flatMap(([, v]) => [v.in, v.out]));
  return (
    <div className="b-reports">
      <div className="b-bar">
        <div className="b-seg">{(['day', 'week', 'month'] as const).map((x) => <button key={x} className={p.period === x ? 'on' : ''} onClick={() => p.setPeriod(x)}>{x}</button>)}</div>
        <button className="b-ghost" onClick={p.prev}>‹ earlier</button><b>{p.label}</b><button className="b-ghost" onClick={p.next}>later ›</button><button className="b-ghost" onClick={p.today}>today</button>
      </div>
      <div className="b-kpis small">
        <div><small>Income</small><b className="income">{fmt(p.income)}</b></div>
        <div><small>Expenses</small><b className="expense">{fmt(p.expense)}</b></div>
        <div><small>Net</small><b>{fmt(p.net)}</b></div>
      </div>
      <div className="b-grid">
        <section className="b-card">
          <h3>Day by day</h3>
          <div className="b-chart">{days.map(([d, v]) => <div key={d}><span><i className="in" style={{ height: `${(v.in / max) * 100}%` }} /><i className="out" style={{ height: `${(v.out / max) * 100}%` }} /></span><small>{d.slice(8)}</small></div>)}</div>
          <h3>By category</h3>
          <table className="b-table"><tbody>{p.byCategory.map((c) => <tr key={c.id}><td>{c.name}</td><td className="num income">{c.in ? c.in.toLocaleString('en-US') : ''}</td><td className="num expense">{c.out ? c.out.toLocaleString('en-US') : ''}</td></tr>)}</tbody></table>
        </section>
        <section className="b-card">
          <h3>Transactions</h3>
          <ul className="b-feed">{p.rows.map((t) => <li key={t.id}><span className={`b-pill ${t.kind}`}>{t.kind === 'income' ? 'IN' : 'OUT'}</span><div><b>{t.tag === 'move' ? t.note : nameOf(t.categoryId)}</b><small>{t.date} · {who(t)} · {chan(t.channel)}</small></div><span className={`num ${t.kind}`}>{t.amount.toLocaleString('en-US')}</span></li>)}</ul>
          <Reconcile />
        </section>
      </div>
    </div>
  );
}

export function VariantB() {
  const [view, setView] = useState<'overview' | 'reports'>('overview');
  const { cash, txs } = useStore();
  const month = new Date().toISOString().slice(0, 7);
  const m = txs.filter((t) => t.date.startsWith(month) && !t.tag);
  const mi = m.filter((t) => t.kind === 'income').reduce((a, t) => a + t.amount, 0);
  const mo = m.filter((t) => t.kind === 'expense').reduce((a, t) => a + t.amount, 0);
  return (
    <div className="b-shell">
      <header className="b-top">
        <div><b>Still Water SDA</b> <span className="b-muted">Church finances</span></div>
        <nav><button className={view === 'overview' ? 'on' : ''} onClick={() => setView('overview')}>Overview</button><button className={view === 'reports' ? 'on' : ''} onClick={() => setView('reports')}>Reports</button></nav>
      </header>
      <div className="b-kpis">
        <div><small>All categories</small><b>{fmt(cash.system)}</b></div>
        <div><small>In the bank</small><b>{fmt(cash.bank)}</b></div>
        <div><small>Petty cash</small><b>{fmt(cash.petty)}</b></div>
        <div><small>This month in</small><b className="income">{fmt(mi)}</b></div>
        <div><small>This month out</small><b className="expense">{fmt(mo)}</b></div>
      </div>
      <div className="b-body">
        <div className="b-main">{view === 'overview' ? <Overview /> : <ReportsView />}</div>
        <Entry />
      </div>
    </div>
  );
}
