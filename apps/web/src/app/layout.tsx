import type { Metadata } from 'next';
import './globals.css';
import { Navigation } from '@/components/Navigation';

export const metadata: Metadata = {
  title: 'Bank Statement Reader',
  description: 'Privacy-first S-Pankki statement reader',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-gray-50">
        <Navigation />
        <main className="w-full min-h-screen">{children}</main>
      </body>
    </html>
  );
}

