'use client';
// PROTOTYPE: small dependency-free SVG charts.
import { useEffect, useRef, useState } from 'react';
import { Bucket, compact } from '@/lib/shared';

const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
};
const n = (v: number) => v.toLocaleString('en-US');

// Measure the box so the SVG is drawn 1:1 and text stays readable on phones.
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(Math.max(260, Math.round(el.clientWidth)));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function BarChart({ data }: { data: Bucket[] }) {
  const [hi, setHi] = useState<number | null>(null);
  const [ref, W] = useWidth();
  const H = W < 500 ? 210 : 250, L = 42, B = 26, T = 10, R = 4;
  const max = niceMax(Math.max(0, ...data.flatMap((d) => [d.in, d.out])));
  const iw = W - L - R, ih = H - T - B;
  const band = iw / data.length;
  const bw = Math.min(20, band * 0.36);
  const y = (v: number) => T + ih - (v / max) * ih;
  const step = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(iw / 34))));
  const shown = hi !== null ? data[hi] : null;
  const empty = data.every((d) => d.in === 0 && d.out === 0);
  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money in and out over the period">
        {[0, 1, 2, 3, 4].map((i) => {
          const v = (max / 4) * i;
          return (
            <g key={i}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="grid" />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" className="axis">{compact(v)}</text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const cx = L + band * i + band / 2;
          return (
            <g key={i} className={hi === i ? 'bar-on' : ''}>
              <rect x={L + band * i} y={T} width={band} height={ih} fill="transparent"
                onPointerEnter={() => setHi(i)} onPointerDown={() => setHi(i)} onPointerLeave={() => setHi(null)} />
              <rect x={cx - bw - 1} y={y(d.in)} width={bw} height={Math.max(0, T + ih - y(d.in))} rx="3" className="bar-in" />
              <rect x={cx + 1} y={y(d.out)} width={bw} height={Math.max(0, T + ih - y(d.out))} rx="3" className="bar-out" />
              {i % step === 0 && <text x={cx} y={H - 8} textAnchor="middle" className="axis">{d.label}</text>}
            </g>
          );
        })}
      </svg>
      <div className="chart-read" aria-live="polite">
        {empty ? 'Nothing recorded in this period yet.' : shown ? (
          <><b>{shown.sub}</b><span className="in-t">In {n(shown.in)}</span><span className="out-t">Out {n(shown.out)}</span></>
        ) : 'Point at or tap a bar to see that day.'}
      </div>
      <div className="legend"><span><i className="sw in" />Money in</span><span><i className="sw out" />Money out</span></div>
    </div>
  );
}

export const PALETTE = ['#0f9d84', '#f2a93b', '#5b6cf0', '#e0566b', '#38a7e8', '#8a5cf6', '#7bb83a', '#8795a1'];

export function Donut({ data, total }: { data: { name: string; value: number }[]; total: number }) {
  const [hi, setHi] = useState<number | null>(null);
  const top = data.slice(0, 6);
  const rest = data.slice(6).reduce((a, d) => a + d.value, 0);
  const items = rest > 0 ? [...top, { name: 'Everything else', value: rest }] : top;
  const r = 62, C = 2 * Math.PI * r;
  let acc = 0;
  if (!total) return <p className="empty">No expenses in this period.</p>;
  const cur = hi !== null ? items[hi] : null;
  return (
    <div className="donut">
      <svg viewBox="0 0 180 180" role="img" aria-label="Where the money went">
        <g transform="rotate(-90 90 90)">
          {items.map((d, i) => {
            const len = (d.value / total) * C;
            const el = (
              <circle key={i} cx="90" cy="90" r={r} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth={hi === i ? 26 : 22}
                strokeDasharray={`${Math.max(0, len - 2)} ${C - Math.max(0, len - 2)}`} strokeDashoffset={-acc}
                onPointerEnter={() => setHi(i)} onPointerLeave={() => setHi(null)} />
            );
            acc += len;
            return el;
          })}
        </g>
        <text x="90" y="84" textAnchor="middle" className="donut-k">{cur ? cur.name.length > 16 ? cur.name.slice(0, 15) + '…' : cur.name : 'Spent'}</text>
        <text x="90" y="106" textAnchor="middle" className="donut-v">{compact(cur ? cur.value : total)}</text>
      </svg>
      <ul className="donut-legend">
        {items.map((d, i) => (
          <li key={d.name} className={hi === i ? 'on' : ''} onPointerEnter={() => setHi(i)} onPointerLeave={() => setHi(null)}>
            <i style={{ background: PALETTE[i % PALETTE.length] }} /><span>{d.name}</span><b>{Math.round((d.value / total) * 100)}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Area({ values, labels }: { values: number[]; labels: string[] }) {
  const [hi, setHi] = useState<number | null>(null);
  const [ref, W] = useWidth();
  const H = 170, P = 8;
  const min = Math.min(...values, 0), max = Math.max(...values, 1);
  const span = max - min || 1;
  const x = (i: number) => P + (i / Math.max(1, values.length - 1)) * (W - 2 * P);
  const y = (v: number) => P + (1 - (v - min) / span) * (H - 2 * P - 14);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(values.length - 1)} ${H - 14} L${x(0)} ${H - 14} Z`;
  const i = hi ?? values.length - 1;
  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money held over the last 30 days"
        onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setHi(Math.max(0, Math.min(values.length - 1, Math.round(((e.clientX - b.left) / b.width) * (values.length - 1))))); }}
        onPointerLeave={() => setHi(null)}>
        <defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity=".35" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
        <path d={area} fill="url(#ag)" />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
        <line x1={x(i)} x2={x(i)} y1={P} y2={H - 14} className="grid" />
        <circle cx={x(i)} cy={y(values[i])} r="5" fill="var(--accent)" stroke="var(--card)" strokeWidth="2" />
      </svg>
      <div className="chart-read"><b>{labels[i]}</b><span>UGX {n(values[i])}</span></div>
    </div>
  );
}
