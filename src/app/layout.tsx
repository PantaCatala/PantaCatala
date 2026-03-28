import type { Metadata, Viewport } from "next";
import { Fraunces, Outfit, JetBrains_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/react";
import "./globals.css";

const fraunces = Fraunces({
  variable: "--font-heading",
  subsets: ["latin"],
  axes: ["SOFT", "WONK", "opsz"],
});

const outfit = Outfit({
  variable: "--font-sans",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: new URL("https://menjometre.cat"),
  title: {
    default: "Menjòmetre — El cercador de menjadores",
    template: "%s | Menjòmetre",
  },
  description:
    "On van els teus impostos? Subvencions i contractes públics a Catalunya, analitzats. Detectem patrons de concentració entre 336.000 entitats. Codi obert.",
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    locale: "ca_ES",
    siteName: "Menjòmetre",
    images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    site: "@menjometre",
    creator: "@menjometre",
    images: ["/opengraph-image"],
  },
};

const IS_PREVIEW = process.env.NEXT_PUBLIC_APP_URL?.includes("preview");

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ca">
      <body
        className={`${fraunces.variable} ${outfit.variable} ${jetbrainsMono.variable} antialiased min-h-screen`}
      >
        {IS_PREVIEW && (
          <div className="sticky top-0 z-50 w-full bg-amber-400 text-amber-950 text-xs text-center py-1.5 px-4 leading-snug">
            <span className="font-semibold">BETA · Accés restringit.</span>{" "}
            Versió en proves per detectar errades i implementar millores. El contingut pot ser incomplet o inexacte.
          </div>
        )}
        {children}
        <Analytics />
      </body>
    </html>
  );
}
