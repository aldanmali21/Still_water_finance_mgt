import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Still Water Church Finances',
  description: 'Funds, offerings and expenses for SDA Still Water church, in one place.',
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#0a6f5e' }, { media: '(prefers-color-scheme: dark)', color: '#0c1413' }],
};

export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('sw-theme');if(t==='dark')document.documentElement.setAttribute('data-theme','dark');else if(t==='system')document.documentElement.removeAttribute('data-theme')}catch(e){}" }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
