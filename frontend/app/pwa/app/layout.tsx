import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { GuestQrEntry } from '@/app/bootstrap';
import { basePath } from '@/app/config';

// Title and description are rendered by the guest app so they follow the selected language.
export const metadata: Metadata = {
  icons: { icon: `${basePath}/diid-company.svg`, apple: `${basePath}/apple-touch-icon.png` },
  appleWebApp: { capable: true, title: 'StayFlow', statusBarStyle: 'default' },
};
// `resizes-visual` is stated rather than left to the browser default: an on-screen keyboard shrinks only the visual
// viewport and never the layout, so the shell keeps its full height on Android Chrome exactly as iOS Safari does.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-visual',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body style={{ margin: 0 }}>
        <GuestQrEntry basePath={basePath} />
        {children}
      </body>
    </html>
  );
}
