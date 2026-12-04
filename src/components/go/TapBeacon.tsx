"use client";

import type { ReactNode } from "react";

/* Tells company-link which company's store badge was tapped, so a fresh
   install (iOS has no install referrer) can open that company on its first
   launch. sendBeacon survives the jump to the store and posts text/plain with
   no headers, which needs no CORS preflight. It sends the company only; the
   function sees the address the request came from and keeps both for at most
   an hour (privacy policy, "Company links"). A failed or missing beacon just
   means the app opens on the plain Welcome. */
export function TapBeacon({
  endpoint,
  slug,
  children,
}: {
  endpoint: string | null;
  slug: string;
  children: ReactNode;
}) {
  function onClickCapture(e: React.MouseEvent<HTMLDivElement>) {
    if (!endpoint || !(e.target as Element).closest("a")) return;
    try {
      navigator.sendBeacon?.(endpoint, JSON.stringify({ action: "tap", slug }));
    } catch {
      /* never stand between the person and the store */
    }
  }
  return <div onClickCapture={onClickCapture}>{children}</div>;
}
