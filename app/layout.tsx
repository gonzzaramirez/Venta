import type { Metadata } from 'next';
import { Geist_Mono, Instrument_Sans } from 'next/font/google';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import './globals.css';

const instrument = Instrument_Sans({
  variable: '--font-instrument',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: { default: 'Venta', template: '%s · Venta' },
  description: 'Punto de venta simple para kioscos',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR" className={`${instrument.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <AnimateUIProvider>{children}</AnimateUIProvider>
      </body>
    </html>
  );
}
