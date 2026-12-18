import '@hai2k2000/aiagent/styles.css';
import './globals.css';
import type { ReactNode } from 'react';
import { Be_Vietnam_Pro } from 'next/font/google';
import AppShell from './AppShell';
import TableRowDetailPopup from './TableRowDetailPopup';

const beVietnam = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-be-vietnam',
});

export const metadata = {
  title: 'AI Tour | Operations',
  description: 'Hệ thống quản lý bán hàng, tour và vận hành của AI Tour',
  icons: {
    icon: '/favicon-32x32.png',
    shortcut: '/favicon-32x32.png',
    apple: '/icon-192.png',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={beVietnam.variable}>
      <body>
        <AppShell>{children}</AppShell>
        <TableRowDetailPopup />
      </body>
    </html>
  );
}
