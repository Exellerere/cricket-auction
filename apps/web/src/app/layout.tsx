import type { Metadata, Viewport } from 'next';
import { Bangers, Barlow_Condensed, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const fontDisplay = Bangers({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const fontCondensed = Barlow_Condensed({
  weight: ['600', '700', '800'],
  subsets: ['latin'],
  variable: '--font-condensed',
  display: 'swap',
});

const fontSans = Plus_Jakarta_Sans({
  weight: ['400', '500', '600', '700', '800'],
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const fontMono = JetBrains_Mono({
  weight: ['500', '700', '800'],
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'PitchPulse Auction™ — Commercial Cricket Auction Platform',
  description:
    'Multi-organisation commercial cricket player auction engine with real-time bidding, atomic purse management, public LED display, and squad analytics.',
  applicationName: 'PitchPulse Auction',
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#0284C7' },
    { media: '(prefers-color-scheme: dark)', color: '#0B1120' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`light ${fontDisplay.variable} ${fontCondensed.variable} ${fontSans.variable} ${fontMono.variable}`}
    >
      <body className="min-h-screen bg-[#BAE6FD] dark:bg-[#0B1120] text-slate-950 dark:text-slate-100 selection:bg-emerald-500 selection:text-white transition-colors duration-200">
        {children}
      </body>
    </html>
  );
}
