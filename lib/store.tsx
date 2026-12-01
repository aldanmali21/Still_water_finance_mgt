'use client';
// Church finance state, backed by Supabase (tables: categories, transactions, cash_count, audit_log).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { configured, supabase } from './supabase';

export type Channel = 'bank' | 'petty';
export type Role = 'treasurer' | 'assistant' | 'viewer';
export type CatKind = 'income' | 'expense' | 'both';
export type Category = { id: string; name: string; archived: boolean; opening: number; kind: CatKind };
export type Tx = {
  id: string;
  at: number;
  date: string; // yyyy-mm-dd
  categoryId: string | null; // null = moving cash between bank and petty cash
  kind: 'income' | 'expense';
  amount: number;
  channel: Channel;
  person: string;
  note: string;
  tag?: 'split' | 'transfer' | 'move';
  groupId?: string | null;
  fresh?: boolean;
};
export type Mode = 'income' | 'expense' | 'split' | 'transfer';
export type Draft = {
  mode: Mode;
  date: string;
  categoryId: string;
  amount: string;
  channel: Channel;
  person: string;
  note: string;
  splits: { categoryId: string; amount: string }[];
  toCategoryId: string;
  moveChannel: boolean;
};
export type Result = { error?: string; warning?: string };
export type HistoryItem = { id: number; at: string; action: string; actor: string | null; changes: string[] };

export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return iso(d);
};
export const fmt = (n: number) => `UGX ${n.toLocaleString('en-US')}`;

export function emptyDraft(cats: Category[], mode: Mode = 'income'): Draft {
  const active = cats.filter((c) => !c.archived);
  const first = active[0]?.id ?? '';
  const second = active[1]?.id ?? first;
  return {
    mode, date: iso(new Date()), categoryId: first, amount: '', channel: 'bank', person: '', note: '',
    splits: [{ categoryId: first, amount: '' }, { categoryId: second, amount: '' }],
    toCategoryId: second, moveChannel: false,
  };
}

type CatRow = { id: string; name: string; archived: boolean; opening: number; kind?: CatKind };
type TxRow = {
  id: string; date: string; category_id: string | null; kind: 'income' | 'expense'; amount: number; channel: Channel;
  person: string; note: string; tag: Tx['tag'] | null; group_id: string | null; created_at: string;
};
const toCat = (r: CatRow): Category => ({ id: r.id, name: r.name, archived: r.archived, opening: Number(r.opening), kind: r.kind ?? 'both' });
const toTx = (r: TxRow): Tx => ({
  id: r.id, at: Date.parse(r.created_at), date: r.date, categoryId: r.category_id, kind: r.kind, amount: Number(r.amount),
  channel: r.channel, person: r.person, note: r.note, tag: r.tag ?? undefined, groupId: r.group_id,
});

async function fetchPaged<T>(table: string, order: { col: string; asc: boolean }[]): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase.from(table).select('*');
    for (const o of order) q = q.order(o.col, { ascending: o.asc });
    const { data, error } = await q.range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const friendly = (m: string) => {
  if (m.includes('categories_name_key')) return 'A category with that name already exists.';
  if (m.includes('violates foreign key')) return 'This category still has transactions, so it cannot be deleted. Archive it instead.';
  if (m.toLowerCase().includes('failed to fetch')) return 'Could not reach the database. Check the internet connection and try again.';
  return m;
};
const num = (v: string) => parseInt(v.replace(/\D/g, '') || '0', 10);

type Store = {
  role: Role; setRole: (r: Role) => void;
  canAdd: boolean; canDelete: boolean; canManage: boolean;
  loading: boolean; loadError: string | null; reload: () => Promise<void>;
  categories: Category[]; txs: Tx[];
  balanceOf: (id: string) => number;
  cash: { bank: number; petty: number; total: number; system: number };
  counted: { bank: number; petty: number }; setCounted: (c: { bank: number; petty: number }) => void;
  nameOf: (id: string | null) => string;
  addCategory: (name: string, kind?: CatKind) => Promise<{ id?: string; error?: string }>;
  updateCategory: (id: string, patch: { name?: string; opening?: number; archived?: boolean; kind?: CatKind }) => Promise<Result>;
  deleteCategory: (id: string) => Promise<Result>;
  submit: (d: Draft) => Promise<Result>;
  updateTx: (id: string, p: { date: string; categoryId: string | null; kind: 'income' | 'expense'; amount: number; channel: Channel; person: string; note: string }) => Promise<Result>;
  deleteTx: (id: string) => Promise<Result>;
  history: (rowId: string) => Promise<HistoryItem[]>;
};
const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('no store');
  return s;
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<Role>('treasurer');
  const [categories, setCategories] = useState<Category[]>([]);
  const [rawTxs, setRawTxs] = useState<Tx[]>([]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [counted, setCountedState] = useState({ bank: 0, petty: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(configured ? null : 'The database address is not set up for this copy of the app.');
  const known = useRef<Set<string> | null>(null);
  const countTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try { const r = localStorage.getItem('sw-role'); if (r === 'treasurer' || r === 'assistant' || r === 'viewer') setRoleState(r); } catch {}
  }, []);
  const setRole = (r: Role) => { setRoleState(r); try { localStorage.setItem('sw-role', r); } catch {} };

  const load = useCallback(async () => {
    if (!configured) return;
    try {
      const [cats, rows, cc] = await Promise.all([
        fetchPaged<CatRow>('categories', [{ col: 'sort_order', asc: true }, { col: 'name', asc: true }]),
        fetchPaged<TxRow>('transactions', [{ col: 'date', asc: false }, { col: 'created_at', asc: false }, { col: 'id', asc: true }]),
        supabase.from('cash_count').select('bank, petty').eq('id', 1).maybeSingle(),
      ]);
      const list = rows.map(toTx);
      if (known.current) {
        const added = list.filter((t) => !known.current!.has(t.id)).map((t) => t.id);
        if (added.length) {
          setFresh((f) => new Set([...f, ...added]));
          setTimeout(() => setFresh((f) => { const n = new Set(f); added.forEach((i) => n.delete(i)); return n; }), 2600);
        }
      }
      known.current = new Set(list.map((t) => t.id));
      setCategories(cats.map(toCat));
      setRawTxs(list);
      if (cc.data && !countTimer.current) setCountedState({ bank: Number(cc.data.bank), petty: Number(cc.data.petty) });
      setLoadError(null);
    } catch (e) {
      setLoadError(friendly(e instanceof Error ? e.message : String(e)));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!configured) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const soon = () => { if (t) clearTimeout(t); t = setTimeout(load, 300); };
    const ch = supabase.channel('church-finance').on('postgres_changes', { event: '*', schema: 'public' }, soon).subscribe();
    const vis = () => { if (document.visibilityState === 'visible') soon(); };
    document.addEventListener('visibilitychange', vis);
    return () => { if (t) clearTimeout(t); document.removeEventListener('visibilitychange', vis); supabase.removeChannel(ch); };
  }, [load]);

  const txs = useMemo(() => rawTxs.map((t) => (fresh.has(t.id) ? { ...t, fresh: true } : t)), [rawTxs, fresh]);

  const store = useMemo<Store>(() => {
    const signed = (t: Tx) => (t.kind === 'income' ? t.amount : -t.amount);
    const balanceOf = (id: string) =>
      (categories.find((c) => c.id === id)?.opening ?? 0) + rawTxs.filter((t) => t.categoryId === id).reduce((a, t) => a + signed(t), 0);
    const bank = rawTxs.filter((t) => t.channel === 'bank').reduce((a, t) => a + signed(t), 0);
    const petty = rawTxs.filter((t) => t.channel === 'petty').reduce((a, t) => a + signed(t), 0);
    const system = categories.reduce((a, c) => a + balanceOf(c.id), 0);
    const nameOf = (id: string | null) => (id ? categories.find((c) => c.id === id)?.name ?? 'Unknown category' : 'Bank / petty cash');
    const canAdd = role !== 'viewer';
    const guard = (ok: boolean): Result | null => (ok ? null : { error: 'Your role cannot do that. Switch role to try it.' });

    const write = async (p: PromiseLike<{ error: { message: string } | null }>): Promise<Result> => {
      const { error } = await p;
      if (error) return { error: friendly(error.message) };
      await load();
      return {};
    };

    const submit = async (d: Draft): Promise<Result> => {
      const denied = guard(canAdd); if (denied) return denied;
      const amount = num(d.amount);
      const base = { date: d.date, channel: d.channel, person: d.person.trim(), note: d.note.trim(), changed_by: role };
      if (!d.date) return { error: 'Pick a date.' };
      type NewRow = typeof base & { category_id: string | null; kind: 'income' | 'expense'; amount: number; tag?: 'split' | 'transfer' | 'move'; group_id?: string };
      let rows: NewRow[] = [];
      let warning: string | undefined;
      if (d.mode === 'income' || d.mode === 'expense') {
        if (!d.categoryId) return { error: 'Pick a category.' };
        if (amount <= 0) return { error: 'Enter an amount above zero.' };
        const left = balanceOf(d.categoryId);
        rows = [{ ...base, category_id: d.categoryId, kind: d.mode, amount }];
        if (d.mode === 'expense' && amount > left) warning = `Saved, but ${nameOf(d.categoryId)} only had ${fmt(Math.max(left, 0))}, so it is now overdrawn.`;
      } else if (d.mode === 'split') {
        const parts = d.splits.map((s) => ({ categoryId: s.categoryId, amount: num(s.amount) })).filter((s) => s.amount > 0);
        if (amount <= 0) return { error: 'Enter the total deposit first.' };
        if (parts.length < 2) return { error: 'A split needs at least two categories with amounts.' };
        const sum = parts.reduce((a, r) => a + r.amount, 0);
        if (sum !== amount) return { error: `The parts add up to ${fmt(sum)} but the deposit is ${fmt(amount)}.` };
        const gid = crypto.randomUUID();
        rows = parts.map((r) => ({ ...base, category_id: r.categoryId, kind: 'income' as const, amount: r.amount, tag: 'split' as const, group_id: gid }));
      } else {
        if (amount <= 0) return { error: 'Enter an amount above zero.' };
        const gid = crypto.randomUUID();
        if (d.moveChannel) {
          const to: Channel = d.channel === 'bank' ? 'petty' : 'bank';
          const lbl = (c: Channel) => (c === 'bank' ? 'bank' : 'petty cash');
          rows = [
            { ...base, category_id: null, kind: 'expense', amount, tag: 'move', group_id: gid, note: base.note || `Moved to ${lbl(to)}` },
            { ...base, category_id: null, kind: 'income', amount, channel: to, tag: 'move', group_id: gid, note: base.note || `Moved from ${lbl(d.channel)}` },
          ];
        } else {
          if (!d.categoryId || !d.toCategoryId) return { error: 'Pick both categories.' };
          if (d.categoryId === d.toCategoryId) return { error: 'Choose two different categories.' };
          const left = balanceOf(d.categoryId);
          rows = [
            { ...base, category_id: d.categoryId, kind: 'expense', amount, tag: 'transfer', group_id: gid, note: base.note || `Transfer to ${nameOf(d.toCategoryId)}` },
            { ...base, category_id: d.toCategoryId, kind: 'income', amount, tag: 'transfer', group_id: gid, note: base.note || `Transfer from ${nameOf(d.categoryId)}` },
          ];
          if (amount > left) warning = `Saved, but ${nameOf(d.categoryId)} only had ${fmt(Math.max(left, 0))}, so it is now overdrawn.`;
        }
      }
      const r = await write(supabase.from('transactions').insert(rows));
      return r.error ? r : { warning };
    };

    const updateTx: Store['updateTx'] = async (id, p) => {
      const denied = guard(canAdd); if (denied) return denied;
      const t = rawTxs.find((x) => x.id === id);
      if (!t) return { error: 'That transaction is gone. It may have been deleted on another device.' };
      if (p.amount <= 0) return { error: 'Enter an amount above zero.' };
      if (t.tag && t.groupId) {
        const common: Record<string, unknown> = { date: p.date, person: p.person.trim(), note: p.note.trim(), changed_by: role };
        if (t.tag !== 'move') common.channel = p.channel;
        return write(supabase.from('transactions').update(common).eq('group_id', t.groupId));
      }
      return write(supabase.from('transactions').update({
        date: p.date, category_id: p.categoryId, kind: p.kind, amount: p.amount, channel: p.channel, person: p.person.trim(), note: p.note.trim(), changed_by: role,
      }).eq('id', id));
    };

    const deleteTx: Store['deleteTx'] = async (id) => {
      const denied = guard(role === 'treasurer'); if (denied) return denied;
      const t = rawTxs.find((x) => x.id === id);
      const ids = t?.tag && t.groupId ? rawTxs.filter((x) => x.groupId === t.groupId).map((x) => x.id) : [id];
      await supabase.from('transactions').update({ changed_by: role }).in('id', ids); // so the history shows who deleted it
      return write(supabase.from('transactions').delete().in('id', ids));
    };

    return {
      role, setRole, canAdd, canDelete: role === 'treasurer', canManage: role === 'treasurer',
      loading, loadError, reload: load, categories, txs, balanceOf, cash: { bank, petty, total: bank + petty, system },
      counted, nameOf,
      setCounted: (c) => {
        setCountedState(c);
        if (countTimer.current) clearTimeout(countTimer.current);
        countTimer.current = setTimeout(async () => {
          await supabase.from('cash_count').update({ bank: c.bank, petty: c.petty }).eq('id', 1);
          countTimer.current = null;
        }, 600);
      },
      addCategory: async (name, kind = 'both') => {
        const denied = guard(canAdd); if (denied) return { error: denied.error };
        const n = name.trim();
        if (!n) return { error: 'Give the category a name.' };
        if (n.length > 80) return { error: 'Keep the name under 80 characters.' };
        if (categories.some((c) => c.name.toLowerCase() === n.toLowerCase())) return { error: 'A category with that name already exists.' };
        const { data, error } = await supabase.from('categories').insert({ name: n, kind, sort_order: categories.length + 1, changed_by: role }).select('id').single();
        if (error) return { error: friendly(error.message) };
        await load();
        return { id: data.id as string };
      },
      updateCategory: async (id, patch) => {
        const denied = guard(role === 'treasurer'); if (denied) return denied;
        const body: Record<string, unknown> = { changed_by: role };
        if (patch.name !== undefined) {
          const n = patch.name.trim();
          if (!n) return { error: 'Give the category a name.' };
          body.name = n;
        }
        if (patch.opening !== undefined) body.opening = patch.opening;
        if (patch.archived !== undefined) body.archived = patch.archived;
        if (patch.kind !== undefined) body.kind = patch.kind;
        return write(supabase.from('categories').update(body).eq('id', id));
      },
      deleteCategory: async (id) => {
        const denied = guard(role === 'treasurer'); if (denied) return denied;
        if (rawTxs.some((t) => t.categoryId === id)) return { error: 'This category has transactions, so it cannot be deleted. Archive it instead.' };
        await supabase.from('categories').update({ changed_by: role }).eq('id', id);
        return write(supabase.from('categories').delete().eq('id', id));
      },
      submit, updateTx, deleteTx,
      history: async (rowId) => {
        const { data } = await supabase.from('audit_log').select('id, at, action, actor, old_row, new_row').eq('row_id', rowId).order('at', { ascending: false }).limit(30);
        const label: Record<string, string> = { date: 'date', amount: 'amount', channel: 'cash', person: 'name', note: 'note', kind: 'type', category_id: 'category', name: 'name', opening: 'opening balance', archived: 'archived' };
        return (data ?? []).map((a) => {
          const o = (a.old_row ?? {}) as Record<string, unknown>, n = (a.new_row ?? {}) as Record<string, unknown>;
          const changes = a.action === 'UPDATE'
            ? Object.keys(label).filter((k) => k in n && String(o[k]) !== String(n[k])).map((k) => {
                const show = (v: unknown) => (k === 'category_id' ? nameOf(v as string | null) : k === 'amount' || k === 'opening' ? Number(v).toLocaleString('en-US') : v === '' || v == null ? 'empty' : String(v));
                return `${label[k]}: ${show(o[k])} to ${show(n[k])}`;
              })
            : [];
          return { id: a.id as number, at: a.at as string, action: a.action as string, actor: (a.actor as string | null) ?? null, changes };
        }).filter((h) => h.action !== 'UPDATE' || h.changes.length > 0);
      },
    };
  }, [role, categories, rawTxs, counted, loading, loadError, load]);

  return <Ctx.Provider value={{ ...store, txs }}>{children}</Ctx.Provider>;
}
