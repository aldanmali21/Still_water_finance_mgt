'use client';
// PROTOTYPE: in-memory church finance state with sample data. Wipe me.
import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';

export type Channel = 'bank' | 'petty';
export type Role = 'treasurer' | 'assistant' | 'viewer';
export type Category = { id: string; name: string; archived: boolean; opening: number };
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

export const DEFAULT_CATEGORIES = [
  'Combined offering', 'Lunch', 'Social Welfare', 'Camp Meeting Expenses', 'Construction', 'Maintenance',
  'Evangelism', 'Youth Fund', 'District Fund', 'Good Samaritan', "Children's Department", 'Adventist Men',
  'Pathfinder & Adventurers', 'Women Ministry', "Elder's Bag", 'Family Treasury', 'Adventurers Club',
  'Publishing Department', 'Prison Ministry', 'Education', 'Church Choir', 'Health Department', 'Bible Society',
  'Church Choir Recording', 'SDA MUST Land', 'ADRA Uganda', 'Bisaso Case', "Residential Pastor's Welfare",
  "Children's Tent", 'Family Life Department', 'Adventist Young Women', 'Nkumba Week of Prayer',
];

export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return iso(d);
};
export const fmt = (n: number) => `UGX ${n.toLocaleString('en-US')}`;
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function emptyDraft(cats: Category[], mode: Mode = 'income'): Draft {
  const first = cats.find((c) => !c.archived)?.id ?? '';
  const second = cats.filter((c) => !c.archived)[1]?.id ?? first;
  return {
    mode, date: iso(new Date()), categoryId: first, amount: '', channel: 'bank', person: '', note: '',
    splits: [{ categoryId: first, amount: '' }, { categoryId: second, amount: '' }],
    toCategoryId: second, moveChannel: false,
  };
}

// [daysAgo, category, kind, amount, channel, person, note]
const SEED: [number, string, 'income' | 'expense', number, Channel, string, string][] = [
  [38, 'Combined offering', 'income', 1850000, 'bank', '', 'Sabbath offering'],
  [38, 'Lunch', 'income', 320000, 'petty', 'Samina family', 'Lunch contribution'],
  [31, 'Construction', 'income', 2400000, 'bank', 'Brother Okello', 'Pledge payment'],
  [31, 'Youth Fund', 'income', 180000, 'petty', '', 'Youth Sabbath offering'],
  [24, 'Lunch', 'expense', 210000, 'petty', 'Mama Joyce', 'Posho, beans and firewood'],
  [24, 'Combined offering', 'income', 1620000, 'bank', '', 'Sabbath offering'],
  [17, 'Maintenance', 'expense', 450000, 'bank', 'Kato Electricals', 'Repair of sound system'],
  [17, 'Construction', 'expense', 1300000, 'bank', 'Sam Hardware', '40 bags of cement'],
  [10, 'Combined offering', 'income', 1740000, 'bank', '', 'Sabbath offering'],
  [10, 'Social Welfare', 'income', 260000, 'petty', 'Sister Grace', 'Welfare collection'],
  [10, 'Good Samaritan', 'expense', 120000, 'petty', 'Family of Mr. Mukasa', 'Hospital bills support'],
  [6, 'Lunch', 'income', 150000, 'petty', 'Namugga family', 'Lunch contribution'],
  [3, 'Evangelism', 'income', 500000, 'bank', 'Adventist Men', 'Evangelism offering'],
  [2, 'Church Choir', 'expense', 90000, 'petty', '', 'Choir transport'],
  [1, 'Combined offering', 'income', 1910000, 'bank', '', 'Sabbath offering'],
  [0, 'Lunch', 'income', 200000, 'petty', 'Samina family', 'Lunch contribution'],
];

function seed(): { categories: Category[]; txs: Tx[] } {
  const categories = DEFAULT_CATEGORIES.map((name) => ({ id: slug(name), name, archived: false, opening: 0 }));
  const txs = SEED.map(([d, cat, kind, amount, channel, person, note], i) => ({
    id: `seed-${i}`, at: i, date: daysAgo(d), categoryId: slug(cat), kind, amount, channel, person, note,
  }));
  return { categories, txs };
}

type Result = { error?: string; warning?: string };
type Store = {
  role: Role; setRole: (r: Role) => void; canAdd: boolean;
  categories: Category[]; txs: Tx[];
  balanceOf: (id: string) => number;
  cash: { bank: number; petty: number; total: number; system: number };
  counted: { bank: number; petty: number }; setCounted: (c: { bank: number; petty: number }) => void;
  addCategory: (name: string) => { id?: string; error?: string };
  toggleArchive: (id: string) => void;
  submit: (d: Draft) => Result;
  nameOf: (id: string | null) => string;
};
const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('no store');
  return s;
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [role, setRole] = useState<Role>('treasurer');
  const [categories, setCategories] = useState<Category[]>([]);
  const [txs, setTxs] = useState<Tx[]>([]);
  const [counted, setCounted] = useState({ bank: 0, petty: 0 });

  useEffect(() => {
    const s = seed();
    setCategories(s.categories);
    setTxs(s.txs);
    const bank = s.txs.reduce((a, t) => a + (t.channel === 'bank' ? (t.kind === 'income' ? t.amount : -t.amount) : 0), 0);
    const petty = s.txs.reduce((a, t) => a + (t.channel === 'petty' ? (t.kind === 'income' ? t.amount : -t.amount) : 0), 0);
    setCounted({ bank, petty: petty - 15000 }); // demo: 15,000 missing from petty cash
    setReady(true);
  }, []);

  const store = useMemo<Store>(() => {
    const signed = (t: Tx) => (t.kind === 'income' ? t.amount : -t.amount);
    const balanceOf = (id: string) =>
      (categories.find((c) => c.id === id)?.opening ?? 0) +
      txs.filter((t) => t.categoryId === id).reduce((a, t) => a + signed(t), 0);
    const bank = txs.filter((t) => t.channel === 'bank').reduce((a, t) => a + signed(t), 0);
    const petty = txs.filter((t) => t.channel === 'petty').reduce((a, t) => a + signed(t), 0);
    const system = categories.reduce((a, c) => a + balanceOf(c.id), 0);
    const nameOf = (id: string | null) => (id ? categories.find((c) => c.id === id)?.name ?? id : 'Bank / petty cash');

    const push = (rows: Omit<Tx, 'id' | 'at' | 'fresh'>[]) =>
      setTxs((prev) => [
        ...prev.map((t) => ({ ...t, fresh: false })),
        ...rows.map((r, i) => ({ ...r, id: `n-${Date.now()}-${i}`, at: Date.now() + i, fresh: true })),
      ]);

    const submit = (d: Draft): Result => {
      const amount = parseInt(d.amount.replace(/\D/g, '') || '0', 10);
      const base = { date: d.date, channel: d.channel, person: d.person.trim(), note: d.note.trim() };
      if (!d.date) return { error: 'Pick a date.' };
      if (d.mode === 'income' || d.mode === 'expense') {
        if (!d.categoryId) return { error: 'Pick a category.' };
        if (amount <= 0) return { error: 'Enter an amount above zero.' };
        const left = balanceOf(d.categoryId);
        push([{ ...base, categoryId: d.categoryId, kind: d.mode, amount }]);
        if (d.mode === 'expense' && amount > left)
          return { warning: `Saved, but ${nameOf(d.categoryId)} only had ${fmt(Math.max(left, 0))} so it is now overdrawn.` };
        return {};
      }
      if (d.mode === 'split') {
        const rows = d.splits.map((s) => ({ categoryId: s.categoryId, amount: parseInt(s.amount.replace(/\D/g, '') || '0', 10) })).filter((s) => s.amount > 0);
        if (amount <= 0) return { error: 'Enter the total deposit first.' };
        if (rows.length < 2) return { error: 'A split needs at least two categories with amounts.' };
        const sum = rows.reduce((a, r) => a + r.amount, 0);
        if (sum !== amount) return { error: `The parts add up to ${fmt(sum)} but the deposit is ${fmt(amount)}.` };
        push(rows.map((r) => ({ ...base, categoryId: r.categoryId, kind: 'income' as const, amount: r.amount, tag: 'split' as const })));
        return {};
      }
      if (amount <= 0) return { error: 'Enter an amount above zero.' };
      if (d.moveChannel) {
        const to: Channel = d.channel === 'bank' ? 'petty' : 'bank';
        push([
          { ...base, categoryId: null, kind: 'expense', amount, tag: 'move', note: base.note || `Moved to ${to === 'bank' ? 'bank' : 'petty cash'}` },
          { ...base, categoryId: null, kind: 'income', amount, channel: to, tag: 'move', note: base.note || `Moved from ${d.channel === 'bank' ? 'bank' : 'petty cash'}` },
        ]);
        return {};
      }
      if (d.categoryId === d.toCategoryId) return { error: 'Choose two different categories.' };
      const left = balanceOf(d.categoryId);
      push([
        { ...base, categoryId: d.categoryId, kind: 'expense', amount, tag: 'transfer', note: base.note || `Transfer to ${nameOf(d.toCategoryId)}` },
        { ...base, categoryId: d.toCategoryId, kind: 'income', amount, tag: 'transfer', note: base.note || `Transfer from ${nameOf(d.categoryId)}` },
      ]);
      if (amount > left) return { warning: `Saved, but ${nameOf(d.categoryId)} only had ${fmt(Math.max(left, 0))} so it is now overdrawn.` };
      return {};
    };

    return {
      role, setRole, canAdd: role !== 'viewer', categories, txs, balanceOf,
      cash: { bank, petty, total: bank + petty, system }, counted, setCounted, nameOf,
      addCategory: (name) => {
        const n = name.trim();
        if (!n) return { error: 'Give the category a name.' };
        if (categories.some((c) => c.name.toLowerCase() === n.toLowerCase())) return { error: 'That category already exists.' };
        const id = slug(n) + '-' + Date.now();
        setCategories((p) => [...p, { id, name: n, archived: false, opening: 0 }]);
        return { id };
      },
      toggleArchive: (id) => setCategories((p) => p.map((c) => (c.id === id ? { ...c, archived: !c.archived } : c))),
      submit,
    };
  }, [role, categories, txs, counted]);

  if (!ready) return null;
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
