import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Inter, Inter_Tight } from 'next/font/google';
import { Providers } from './providers';
import './globals.css';

// next/font autoaloja las fuentes en el build: el navegador no le pide nada a Google.
const inter = Inter({ variable: '--font-inter', subsets: ['latin'] });
const interTight = Inter_Tight({
  variable: '--font-inter-tight',
  subsets: ['latin'],
  weight: ['400', '500'],
});

const description =
  'Pregúntale a tu cartera de cuentas por cobrar y recibe la respuesta ya armada: indicadores, tablas y gráficas. Demo independiente con datos ficticios.';

// Las imágenes de la vista previa necesitan una dirección absoluta. En Vercel sale del dominio de
// producción; en local, del servidor de desarrollo.
const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'Cartera · Pregúntale a tu cobranza',
  description,
  // Es una demo: no debe indexarse.
  robots: { index: false, follow: false },
  openGraph: {
    title: 'Cartera · Pregúntale a tu cobranza',
    description,
    locale: 'es_MX',
    type: 'website',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { colorScheme: 'light' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-MX" className={`${inter.variable} ${interTight.variable} h-full`}>
      <body className="flex min-h-full flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
