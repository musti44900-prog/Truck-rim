import type { Metadata } from 'next';
import { Inter, Bebas_Neue } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
const bebas = Bebas_Neue({
  subsets: ['latin'],
  weight: '400',
  display: 'swap',
  variable: '--font-bebas',
});

export const metadata: Metadata = {
  title: 'ROLLING COAL — See It On Your Truck',
  description: 'AI-powered truck rim previews. Upload, pick, and see it on your truck in seconds.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${bebas.variable}`}>
      <body className="font-sans">
        <div className="min-h-screen">
          <header className="sticky top-0 z-30 border-b border-line bg-[#0e0e0e]/90 backdrop-blur">
            <div className="max-w-6xl mx-auto px-5 sm:px-8 py-4 flex items-center justify-between">
              <a href="/" className="flex items-center gap-3">
                <span
                  className="w-8 h-8 rounded-md flex items-center justify-center text-[12px] font-black"
                  style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
                >
                  RC
                </span>
                <span
                  className="font-display text-2xl leading-none tracking-[0.06em]"
                  style={{ fontFamily: 'var(--font-bebas), Bebas Neue, Inter, sans-serif' }}
                >
                  ROLLING COAL
                </span>
              </a>
              <span className="hidden sm:block eyebrow">See it before you buy</span>
            </div>
          </header>
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
