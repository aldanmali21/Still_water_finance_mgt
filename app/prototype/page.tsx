'use client';
// PROTOTYPE (throwaway). Question: what should the church finance app look like?
// Three variants of the whole app, switchable with ?variant=A|B|C, on /prototype.
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { StoreProvider } from './store';
import { PrototypeSwitcher } from './Switcher';
import { VariantA } from './VariantA';
import { VariantB } from './VariantB';
import { VariantC } from './VariantC';

const VARIANTS = [
  { key: 'A', name: 'Phone ledger (tabs)' },
  { key: 'B', name: 'Dashboard cockpit' },
  { key: 'C', name: 'Cash book (paper style)' },
];

function Switch() {
  const v = useSearchParams().get('variant') ?? 'A';
  return (
    <>
      {v === 'A' && <VariantA />}
      {v === 'B' && <VariantB />}
      {v === 'C' && <VariantC />}
      <PrototypeSwitcher variants={VARIANTS} current={v} />
    </>
  );
}

export default function Page() {
  return (
    <StoreProvider>
      <Suspense>
        <Switch />
      </Suspense>
    </StoreProvider>
  );
}
