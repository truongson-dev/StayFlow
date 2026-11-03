import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ConsoleApp } from '@/app/bootstrap';
import { ConsoleProvider } from '@/app/providers';
export const metadata: Metadata = {
  title: 'StayFlow · Console',
  description: 'Console quản trị khách sạn',
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body style={{ margin: 0 }}>
        <ConsoleProvider>
          <ConsoleApp />
          {children}
        </ConsoleProvider>
      </body>
    </html>
  );
}
