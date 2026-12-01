'use client';
// PROTOTYPE (throwaway, in-memory sample data). Layout A won the earlier three-way comparison and is rebuilt here
// as a responsive app. The B and C variants live in git history (commit 1714319).
import { StoreProvider } from './store';
import { App } from './App';

export default function Page() {
  return (
    <StoreProvider>
      <App />
    </StoreProvider>
  );
}
