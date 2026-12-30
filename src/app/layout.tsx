import type { Metadata } from "next";
import { Inter, Geist_Mono, Space_Grotesk, Barlow_Condensed } from "next/font/google";
import "./globals.css";
// Design experiments on trial: one numbered block each, easy to drop.
import "./experiencias.css";
import "./aovivo.css";
import "./jogos.css";
import "./bots.css";
import "./mais.css";
import "./ideias.css";
import { PREFS_SCRIPT } from "@/lib/prefs";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
  display: "swap",
});

// Scoreboard type for titles and big numbers.
const barlowCondensed = Barlow_Condensed({
  variable: "--font-sport",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Touchline",
  description: "Análise de futebol e registo pessoal de apostas desportivas",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-PT"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${spaceGrotesk.variable} ${geistMono.variable} ${barlowCondensed.variable} h-full antialiased`}
    >
      <body className="font-sans min-h-full flex flex-col text-neutral-100">
        <script dangerouslySetInnerHTML={{ __html: PREFS_SCRIPT }} />
        {children}
      </body>
    </html>
  );
}
