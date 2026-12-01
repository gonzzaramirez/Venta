import type { Metadata } from 'next';
import { Bricolage_Grotesque, Geist_Mono, Instrument_Sans } from 'next/font/google';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import { GooeyToaster } from '@/components/ui/goey-toaster';
import './globals.css';

const instrument = Instrument_Sans({ variable: '--font-instrument', subsets: ['latin'], display: 'swap' });
const bricolage = Bricolage_Grotesque({ variable: '--font-bricolage', subsets: ['latin'], display: 'swap', weight: ['500','600','700','800'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Venta', template: '%s · Venta' },
  description: 'Punto de venta simple para kioscos',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={`${instrument.variable} ${bricolage.variable} ${geistMono.variable} h-full antialiased`} lang="es-AR">
      <body className="min-h-full">
        <AnimateUIProvider>
          <GooeyToaster
            position="top-right"
            preset="snappy"
            showProgress={false}
            sound={false}
          />
          {children}
        </AnimateUIProvider>
      </body>
    </html>
  );
}





