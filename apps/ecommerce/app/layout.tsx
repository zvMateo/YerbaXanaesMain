import type { Metadata } from "next";
import { Alegreya_Sans, Mate, Patrick_Hand_SC } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";
import { Providers } from "@/components/providers";

// Three voices taken from the Yerba Xana logo:
// Mate (Eduardo Tunni, Argentina) for display, after the logo's serif caps;
// Patrick Hand SC for short hand labels, after the logo's ring lettering;
// Alegreya Sans (Huerta Tipográfica, Argentina) for everything read.
const mate = Mate({
  variable: "--font-mate",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
});
const patrickHand = Patrick_Hand_SC({
  variable: "--font-patrick-hand-sc",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});
const alegreyaSans = Alegreya_Sans({
  variable: "--font-alegreya-sans",
  subsets: ["latin"],
  weight: ["400", "500", "700", "800"],
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://yerbaxanaes.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "YerbaXanaes | Yerba agroecológica de Misiones",
    template: "%s | YerbaXanaes",
  },
  description:
    "Yerba mate agroecológica de Misiones, directo del productor y fraccionada en Villa del Rosario, Córdoba. Mates, bombillas y accesorios. Envíos a todo el país.",
  keywords: [
    "yerba mate",
    "yerba agroecológica",
    "yerba de Misiones",
    "mates",
    "bombillas",
    "yerba argentina",
    "tereré",
    "comprar yerba mate",
    "yerba mate online",
    "accesorios mate",
  ],
  authors: [{ name: "YerbaXanaes" }],
  creator: "YerbaXanaes",
  publisher: "YerbaXanaes",
  openGraph: {
    type: "website",
    locale: "es_AR",
    url: siteUrl,
    siteName: "YerbaXanaes",
    title: "YerbaXanaes | Yerba agroecológica de Misiones",
    description:
      "Yerba agroecológica de Misiones, fraccionada en Villa del Rosario, Córdoba. Envíos a todo el país.",
  },
  twitter: {
    card: "summary_large_image",
    title: "YerbaXanaes | Yerba agroecológica de Misiones",
    description:
      "Yerba agroecológica de Misiones, fraccionada en Villa del Rosario, Córdoba. Envíos a todo el país.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  alternates: {
    canonical: siteUrl,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" data-scroll-behavior="smooth">
      <body
        className={`${mate.variable} ${patrickHand.variable} ${alegreyaSans.variable} font-sans antialiased bg-background text-foreground overflow-x-clip`}
      >
        <noscript>
          <style>{`.home-reveal,[data-home-reveal]{opacity:1!important;transform:none!important}`}</style>
        </noscript>
        <Providers>{children}</Providers>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
