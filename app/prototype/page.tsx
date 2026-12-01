import { redirect } from 'next/navigation';

// The old prototype link now opens the real app.
export default function Prototype() {
  redirect('/');
}
