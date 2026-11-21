import { createRootRoute, HeadContent, Outlet, Scripts, useRouterState } from "@tanstack/react-router";
import { PV_SPLASH_SCRIPT, PvSplash } from "@/components/pv-brand";
import { Toaster } from "sonner";
import { AppStateProvider } from "@/lib/app-state";
import { trackVisit } from "@/lib/api/traffic";
import { useEffect } from "react";
import appCss from "../styles.css?url";

const TITLE = "King Codes · QR codes, barcodes and staff check-in";
const DESCRIPTION =
  "Design branded QR codes and barcodes, track scans, protect content with a PIN and run QR staff attendance. Built for Nigerian businesses, priced in naira.";

// Applies the saved theme before first paint so there is no flash.
const THEME_SCRIPT = `try{var t=localStorage.getItem("kc-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "author", content: "PROMISEVISUALS" },
      { name: "creator", content: "PROMISEVISUALS" },
      { name: "publisher", content: "PROMISEVISUALS" },
      { name: "theme-color", content: "#17131F" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "King Codes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "King Codes" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:image", content: "/og.jpg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "twitter:image", content: "/og.jpg" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "/icon-192.png" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  component: RootDocument,
});

function RootDocument() {
  // The opening splash belongs to the app itself, not to pages people reach by scanning someone else's code.
  const path = useRouterState({ select: (st) => st.location.pathname });
  const showSplash = path === "/" || path.startsWith("/app") || path === "/advertise";
  // Visitor counts cover the King Codes site itself, not people scanning a customer's code.
  useEffect(() => {
    if (!showSplash) return;
    const t = window.setTimeout(trackVisit, 800);
    return () => window.clearTimeout(t);
  }, [path, showSplash]);
  return (
    <html lang="en-NG" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT + PV_SPLASH_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {showSplash ? <PvSplash /> : null}
        <AppStateProvider>
          <Outlet />
        </AppStateProvider>
        <Toaster position="top-center" theme="system" richColors closeButton={false} duration={3000} />
        <Scripts />
      </body>
    </html>
  );
}
