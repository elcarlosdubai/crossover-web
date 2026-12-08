"use client";

import { Analytics } from "@vercel/analytics/next";

export default function VercelAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => {
        try {
          const url = new URL(event.url);
          if (url.pathname.startsWith("/admin")) {
            return null;
          }
        } catch {
          // Si falla el parseo, enviar normal
        }
        return event;
      }}
    />
  );
}
