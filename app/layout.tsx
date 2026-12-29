import type { Metadata } from 'next';
import { Geist_Mono, Inter } from 'next/font/google';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import { GooeyToaster } from '@/components/ui/goey-toaster';
import './globals.css';

const inter = Inter({ variable: '--font-inter', subsets: ['latin'], display: 'swap' });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Venta', template: '%s · Venta' },
  description: 'Punto de venta simple para kioscos',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={`${inter.variable} ${geistMono.variable} h-full antialiased`} lang="es-AR">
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





