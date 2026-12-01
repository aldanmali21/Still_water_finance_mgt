'use client';
// PROTOTYPE variant C: cash book. Looks like the treasurer's paper sheet: numbered category column with balances, ruled journal beside it, quick-entry line at the bottom.
import { useState } from 'react';
import { fmt, useStore } from './store';
import { Reconcile, chan, digits, usePeriod, useDraft } from './shared';

function QuickEntry({ categoryId }: { categoryId: string | null }) {
  const { categories } = useStore();
  const { d, set, submit, msg } = useDraft('income');
  const active = categories.filter((c) => !c.archived);
  const [dialog, setDialog] = useState<null | 'split' | 'transfer'>(null);
  const cat = categoryId ?? d.categoryId;
  // prototype shortcut: write mode and category straight onto the draft, then submit
  const post = (kind: 'income' | 'expense') => { d.mode = kind; d.categoryId = cat; submit(); };
  return (
    <div className="c-entry">
      <div className="c-line">
        <input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} />
        <input placeholder="Details / from whom" value={d.person} onChange={(e) => set({ person: e.target.value })} />
        <select value={cat} onChange={(e) => set({ categoryId: e.target.value })}>{active.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select value={d.channel} onChange={(e) => set({ channel: e.target.value as 'bank' | 'petty' })}><option value="bank">Bank</option><option value="petty">Petty cash</option></select>
        <input className="amt" inputMode="numeric" placeholder="Amount" value={digits(d.amount)} onChange={(e) => set({ amount: e.target.value })} />
        <button className="in" onClick={() => post('income')}>Receive</button>
        <button className="out" onClick={() => post('expense')}>Pay out</button>
        <button className="plain" onClick={() => setDialog('split')}>Split…</button>
        <button className="plain" onClick={() => setDialog('transfer')}>Transfer…</button>
      </div>
      {msg && <p className={`c-msg ${msg.kind}`}>{msg.text}</p>}
      {dialog && <Dialog kind={dialog} close={() => setDialog(null)} />}
    </div>
  );
}

function Dialog({ kind, close }: { kind: 'split' | 'transfer'; close: () => void }) {
  const { categories } = useStore();
  const { d, set, submit, msg } = useDraft(kind);
  const active = categories.filter((c) => !c.archived);
  const Cat = ({ value, on }: { value: string; on: (v: string) => void }) => <select value={value} onChange={(e) => on(e.target.value)}>{active.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>;
  return (
    <div className="c-modal" onClick={close}>
      <div className="c-dialog" onClick={(e) => e.stopPropagation()}>
        <h3>{kind === 'split' ? 'Split one deposit across categories' : 'Transfer'}</h3>
        <label>Amount<input inputMode="numeric" value={digits(d.amount)} onChange={(e) => set({ amount: e.target.value })} /></label>
        {kind === 'transfer' && <label><input type="checkbox" checked={d.moveChannel} onChange={(e) => set({ moveChannel: e.target.checked })} /> Between bank and petty cash</label>}
        {kind === 'transfer' && !d.moveChannel && <><label>From<Cat value={d.categoryId} on={(v) => set({ categoryId: v })} /></label><label>To<Cat value={d.toCategoryId} on={(v) => set({ toCategoryId: v })} /></label></>}
        {kind === 'split' && d.splits.map((s, i) => (
          <div key={i} className="c-two"><Cat value={s.categoryId} on={(v) => set({ splits: d.splits.map((x, j) => (j === i ? { ...x, categoryId: v } : x)) })} /><input inputMode="numeric" placeholder="Part" value={digits(s.amount)} onChange={(e) => set({ splits: d.splits.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)) })} /></div>
        ))}
        {kind === 'split' && <button className="plain" onClick={() => set({ splits: [...d.splits, { categoryId: active[0]?.id ?? '', amount: '' }] })}>+ another line</button>}
        <label>{kind === 'transfer' && d.moveChannel ? 'Taken from' : 'Through'}<select value={d.channel} onChange={(e) => set({ channel: e.target.value as 'bank' | 'petty' })}><option value="bank">Bank</option><option value="petty">Petty cash</option></select></label>
        {msg && <p className={`c-msg ${msg.kind}`}>{msg.text}</p>}
        <div className="c-two"><button className="plain" onClick={close}>Close</button><button className="in" onClick={() => { if (submit()) setTimeout(close, 600); }}>Record</button></div>
      </div>
    </div>
  );
}

export function VariantC() {
  const { categories, balanceOf, cash, canAdd, addCategory, toggleArchive, nameOf } = useStore();
  const p = usePeriod();
  const [sel, setSel] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);
  const rows = sel ? p.rows.filter((t) => t.categoryId === sel) : p.rows;
  return (
    <div className="c-shell">
      <header className="c-head">
        <h1>SDA Still Water Church</h1>
        <p>Cash book · {p.label}</p>
      </header>
      <div className="c-bar">
        {(['day', 'week', 'month'] as const).map((x) => <button key={x} className={p.period === x ? 'on' : ''} onClick={() => p.setPeriod(x)}>{x}</button>)}
        <button onClick={p.prev}>‹</button><button onClick={p.today}>today</button><button onClick={p.next}>›</button>
        <button className={showReport ? 'on' : ''} onClick={() => setShowReport(!showReport)}>Report</button>
      </div>
      <div className="c-cols">
        <aside className="c-sheet">
          <table>
            <thead><tr><th>No</th><th>Details</th><th className="r">Balance</th></tr></thead>
            <tbody>
              <tr className={!sel ? 'sel' : ''} onClick={() => setSel(null)}><td></td><td>All categories</td><td className="r">{cash.system.toLocaleString('en-US')}</td></tr>
              {categories.map((c, i) => (
                <tr key={c.id} className={`${sel === c.id ? 'sel' : ''} ${c.archived ? 'archived' : ''}`} onClick={() => setSel(c.id)}>
                  <td>{i + 1}</td><td>{c.name}{c.archived && ' (archived)'}</td><td className={`r ${balanceOf(c.id) < 0 ? 'neg' : ''}`}>{balanceOf(c.id).toLocaleString('en-US')}</td>
                </tr>
              ))}
              <tr className="tot"><td></td><td>Total (system balance)</td><td className="r">{cash.system.toLocaleString('en-US')}</td></tr>
              <tr><td></td><td>Bank</td><td className="r">{cash.bank.toLocaleString('en-US')}</td></tr>
              <tr><td></td><td>Petty cash</td><td className="r">{cash.petty.toLocaleString('en-US')}</td></tr>
            </tbody>
          </table>
          {canAdd && (
            <form className="c-newcat" onSubmit={(e) => { e.preventDefault(); const r = addCategory(name); setErr(r); if (!r) setName(''); }}>
              <input placeholder="Add a new category" value={name} onChange={(e) => setName(e.target.value)} /><button>Add</button>
              {sel && <button type="button" className="plain" onClick={() => toggleArchive(sel)}>{categories.find((c) => c.id === sel)?.archived ? 'Restore selected' : 'Archive selected'}</button>}
              {err && <p className="c-msg error">{err}</p>}
            </form>
          )}
        </aside>
        <section className="c-journal">
          {showReport && (
            <div className="c-report">
              <div className="c-sums"><span>Received <b className="in">{fmt(p.income)}</b></span><span>Paid out <b className="out">{fmt(p.expense)}</b></span><span>Net <b>{fmt(p.net)}</b></span></div>
              <table><tbody>{p.byCategory.map((c) => <tr key={c.id}><td>{c.name}</td><td className="r in">{c.in ? c.in.toLocaleString('en-US') : ''}</td><td className="r out">{c.out ? c.out.toLocaleString('en-US') : ''}</td></tr>)}</tbody></table>
              <Reconcile />
            </div>
          )}
          <h3>{sel ? nameOf(sel) : 'Journal, all categories'} <small>updates as entries are made</small></h3>
          <table className="c-tx">
            <thead><tr><th>Date</th><th>Details</th><th>Category</th><th>Cash</th><th className="r">Received</th><th className="r">Paid out</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className={t.fresh ? 'fresh' : ''}>
                  <td>{t.date.slice(5)}</td><td>{t.person || t.note}{t.tag && <em> ({t.tag})</em>}</td><td>{nameOf(t.categoryId)}</td><td>{chan(t.channel)}</td>
                  <td className="r in">{t.kind === 'income' ? t.amount.toLocaleString('en-US') : ''}</td><td className="r out">{t.kind === 'expense' ? t.amount.toLocaleString('en-US') : ''}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={6} className="empty">No entries in this period.</td></tr>}
            </tbody>
          </table>
          {canAdd ? <QuickEntry categoryId={sel} /> : <p className="c-msg">Viewers can read the book but not write in it.</p>}
        </section>
      </div>
    </div>
  );
}
