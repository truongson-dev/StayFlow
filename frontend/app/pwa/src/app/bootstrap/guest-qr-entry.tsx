import Script from 'next/script';
import { guestQrEntryScript } from '@/shared/qr-entry';

/** Captures room QR links before framework navigation can strip them during hydration. */
export function GuestQrEntry({ basePath }: { basePath: string }) {
  return (
    <Script id="stayflow-guest-qr-entry" strategy="beforeInteractive">
      {guestQrEntryScript(basePath)}
    </Script>
  );
}
