import type { Metadata } from "next";
import { JetBrains_Mono, Manrope } from "next/font/google";
import "./globals.css";

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], display: "swap" });
const jbMono = JetBrains_Mono({ variable: "--font-jbmono", subsets: ["latin"], weight: ["400", "500"], display: "swap" });

export const metadata: Metadata = {
  title: "Call Desk (sample with made-up data)",
  description:
    "Sample adviser portal for an invented property-investment advice firm: a webhook inbox with retries and dead letters, client timelines, and answers that cite call lines.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-AU" className={`${manrope.variable} ${jbMono.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col font-sans">
        <p className="bg-ink px-4 py-2 text-center text-sm font-semibold text-white">Sample with made-up data</p>
        <div className="flex-1">{children}</div>
        <footer className="mt-10 border-t border-line px-4 py-8 text-center text-sm text-ink-soft">
          <p className="font-semibold text-ink">Sample by Syed Hussain Saber. The firm, clients, calls and figures are made up.</p>
          <p className="mt-1">The phone system and CRM are simulated in your browser. Only questions you ask are sent to the server.</p>
        </footer>
      </body>
    </html>
  );
}
