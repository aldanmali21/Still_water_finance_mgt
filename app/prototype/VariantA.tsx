'use client';
// PROTOTYPE variant A: phone ledger. One column, bottom tab bar, big thumb-friendly rows.
import { useState } from 'react';
import { Mode, Tx, fmt, useStore } from './store';
import { Reconcile, chan, digits, usePeriod, useDraft, who } from './shared';

type Tab = 'categories' | 'activity' | 'add' | 'reports';

function TxRow({ t }: { t: Tx }) {
  const { nameOf } = useStore();
  return (
    <li className={`a-tx ${t.fresh ? 'fresh' : ''}`}>
      <div>
        <b>{t.tag === 'move' ? t.note : nameOf(t.categoryId)}</b>
        <small>{t.tag === 'move' ? chan(t.channel) : `${who(t)} · ${chan(t.channel)}${t.tag ? ` · ${t.tag}` : ''}`}</small>
      </div>
      <span className={t.kind}>{t.kind === 'income' ? '+' : '−'}{t.amount.toLocaleString('en-US')}</span>
    </li>
  );
}

function Grouped({ rows }: { rows: Tx[] }) {
  const days = [...new Set(rows.map((r) => r.date))];
  if (!rows.length) return <p className="a-empty">Nothing recorded for this period.</p>;
  return (
    <>
      {days.map((d) => (
        <section key={d}>
          <h4 className="a-day">{new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</h4>
          <ul className="a-list">{rows.filter((r) => r.date === d).map((t) => <TxRow key={t.id} t={t} />)}</ul>
        </section>
      ))}
    </>
  );
}

function Categories() {
  const { categories, balanceOf, cash, canAdd, addCategory, toggleArchive, txs } = useStore();
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const list = categories.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="a-hero">
        <small>Total in all categories</small>
        <strong>{fmt(cash.system)}</strong>
        <small>Bank {cash.bank.toLocaleString('en-US')} · Petty cash {cash.petty.toLocaleString('en-US')}</small>
      </div>
      <input className="a-search" placeholder="Search categories" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="a-list">
        {list.map((c) => (
          <li key={c.id} className={c.archived ? 'archived' : ''}>
            <button className="a-cat" onClick={() => setOpen(open === c.id ? null : c.id)}>
              <span>{c.name}{c.archived && <em> archived</em>}</span>
              <b className={balanceOf(c.id) < 0 ? 'neg' : ''}>{balanceOf(c.id).toLocaleString('en-US')}</b>
            </button>
            {open === c.id && (
              <div className="a-detail">
                <ul className="a-list">
                  {txs.filter((t) => t.categoryId === c.id).sort((a, b) => b.at - a.at).slice(0, 6).map((t) => <TxRow key={t.id} t={t} />)}
                </ul>
                {canAdd && <button className="a-link" onClick={() => toggleArchive(c.id)}>{c.archived ? 'Bring back this category' : 'Archive this category'}</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {canAdd && (
        <form className="a-newcat" onSubmit={(e) => { e.preventDefault(); const r = addCategory(name); setErr(r); if (!r) setName(''); }}>
          <input placeholder="New category name" value={name} onChange={(e) => setName(e.target.value)} />
          <button>Add category</button>
          {err && <p className="a-err">{err}</p>}
        </form>
      )}
    </>
  );
}

function AddTab({ done }: { done: () => void }) {
  const { categories, canAdd } = useStore();
  const { d, set, submit, msg } = useDraft();
  const active = categories.filter((c) => !c.archived);
  if (!canAdd) return <p className="a-empty">Viewers can look but not add. Switch role at the bottom to try adding.</p>;
  const modes: [Mode, string][] = [['income', 'Money in'], ['expense', 'Money out'], ['split', 'Split deposit'], ['transfer', 'Transfer']];
  const Cat = ({ value, on }: { value: string; on: (v: string) => void }) => (
    <select value={value} onChange={(e) => on(e.target.value)}>{active.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
  );
  return (
    <form className="a-form" onSubmit={(e) => { e.preventDefault(); if (submit()) setTimeout(done, 700); }}>
      <div className="a-chips">{modes.map(([m, l]) => <button type="button" key={m} className={d.mode === m ? 'on' : ''} onClick={() => set({ mode: m })}>{l}</button>)}</div>
      <label>{d.mode === 'split' ? 'Total deposit (UGX)' : 'Amount (UGX)'}
        <input className="a-amount" inputMode="numeric" placeholder="0" value={digits(d.amount)} onChange={(e) => set({ amount: e.target.value })} />
      </label>
      {d.mode === 'transfer' && (
        <label className="a-check"><input type="checkbox" checked={d.moveChannel} onChange={(e) => set({ moveChannel: e.target.checked })} /> Move cash between bank and petty cash</label>
      )}
      {(d.mode === 'income' || d.mode === 'expense' || (d.mode === 'transfer' && !d.moveChannel)) && (
        <label>{d.mode === 'transfer' ? 'From category' : 'Category'}<Cat value={d.categoryId} on={(v) => set({ categoryId: v })} /></label>
      )}
      {d.mode === 'transfer' && !d.moveChannel && <label>To category<Cat value={d.toCategoryId} on={(v) => set({ toCategoryId: v })} /></label>}
      {d.mode === 'split' && d.splits.map((s, i) => (
        <div className="a-split" key={i}>
          <Cat value={s.categoryId} on={(v) => set({ splits: d.splits.map((x, j) => (j === i ? { ...x, categoryId: v } : x)) })} />
          <input inputMode="numeric" placeholder="Amount" value={digits(s.amount)} onChange={(e) => set({ splits: d.splits.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)) })} />
        </div>
      ))}
      {d.mode === 'split' && <button type="button" className="a-link" onClick={() => set({ splits: [...d.splits, { categoryId: active[0]?.id ?? '', amount: '' }] })}>+ another category</button>}
      <label>{d.mode === 'transfer' && d.moveChannel ? 'Take it from' : 'Through'}
        <select value={d.channel} onChange={(e) => set({ channel: e.target.value as 'bank' | 'petty' })}><option value="bank">Bank</option><option value="petty">Petty cash</option></select>
      </label>
      {d.mode !== 'transfer' && <label>{d.mode === 'expense' ? 'Paid to' : 'Received from'} (optional)<input placeholder="e.g. Samina family" value={d.person} onChange={(e) => set({ person: e.target.value })} /></label>}
      <label>Note (optional)<input value={d.note} onChange={(e) => set({ note: e.target.value })} /></label>
      <label>Date<input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} /></label>
      {msg && <p className={`a-msg ${msg.kind}`}>{msg.text}</p>}
      <button className="a-save">Save</button>
    </form>
  );
}

function Reports() {
  const p = usePeriod();
  return (
    <>
      <div className="a-seg">{(['day', 'week', 'month'] as const).map((x) => <button key={x} className={p.period === x ? 'on' : ''} onClick={() => p.setPeriod(x)}>{x[0].toUpperCase() + x.slice(1)}</button>)}</div>
      <div className="a-nav"><button onClick={p.prev}>‹</button><button onClick={p.today}>{p.label}</button><button onClick={p.next}>›</button></div>
      <div className="a-sums"><div><small>In</small><b className="income">{p.income.toLocaleString('en-US')}</b></div><div><small>Out</small><b className="expense">{p.expense.toLocaleString('en-US')}</b></div><div><small>Net</small><b>{p.net.toLocaleString('en-US')}</b></div></div>
      <h4 className="a-day">By category</h4>
      <ul className="a-list">{p.byCategory.map((c) => <li key={c.id} className="a-tx"><div><b>{c.name}</b></div><span>{c.in ? <i className="income">+{c.in.toLocaleString('en-US')} </i> : null}{c.out ? <i className="expense">−{c.out.toLocaleString('en-US')}</i> : null}</span></li>)}</ul>
      <Grouped rows={p.rows} />
      <Reconcile />
    </>
  );
}

export function VariantA() {
  const [tab, setTab] = useState<Tab>('categories');
  const { txs } = useStore();
  const recent = [...txs].sort((a, b) => b.at - a.at).slice(0, 40);
  const tabs: [Tab, string][] = [['categories', 'Categories'], ['activity', 'Activity'], ['add', '+ Add'], ['reports', 'Reports']];
  return (
    <div className="a-shell">
      <header className="a-top"><b>Still Water SDA</b><small>Church finances</small></header>
      <main>
        {tab === 'categories' && <Categories />}
        {tab === 'activity' && <><h3>Happening now</h3><Grouped rows={recent} /></>}
        {tab === 'add' && <AddTab done={() => setTab('activity')} />}
        {tab === 'reports' && <Reports />}
      </main>
      <nav className="a-tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
    </div>
  );
}
