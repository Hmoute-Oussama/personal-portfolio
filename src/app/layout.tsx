import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import { MotionController } from "@/components/motion-controller";
import { AssistantPanel } from "@/components/agent/assistant-panel";
import { SiteHeader } from "@/components/site-header";
import { portfolio } from "@/config/portfolio";
import "./globals.css";

const appUrl = process.env.APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: `${portfolio.name} — ${portfolio.title}`,
    template: `%s — ${portfolio.name}`,
  },
  description: portfolio.introduction,
  applicationName: `${portfolio.name} Portfolio`,
  authors: [{ name: portfolio.name }],
  openGraph: {
    title: `${portfolio.name} — ${portfolio.title}`,
    description: portfolio.introduction,
    type: "website",
    url: "/",
    siteName: portfolio.name,
  },
  twitter: {
    card: "summary",
    title: `${portfolio.name} — ${portfolio.title}`,
    description: portfolio.introduction,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f3f0e8",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <MotionController />
        <noscript>
          <style>{`
            body > div[id^="S:"][hidden] { display: block !important; }
            body > div[id^="S:"][hidden] [hidden] { display: none !important; }
            .route-loading { display: none !important; }
            @media (max-width: 760px) {
              .menu-button { display: none !important; }
              .header-inner { min-height: 64px; flex-wrap: wrap; padding: 12px 0; }
              .primary-navigation { position: static !important; display: block !important; width: 100%; padding: 0; border: 0; background: transparent; opacity: 1 !important; visibility: visible !important; pointer-events: auto !important; transform: none !important; }
              .nav-links { display: flex !important; flex-wrap: wrap; gap: 4px 18px; }
              .nav-links a { padding: 6px 0; border: 0; }
              .nav-social { display: none !important; }
            }
          `}</style>
        </noscript>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <SiteHeader />
        {children}
        <AssistantPanel />
      </body>
    </html>
  );
}
