"use client";

import type { ReactNode } from "react";

/* Tells the install match (mgcj-app company-link) which company's store
   badge was tapped, so a fresh install (iOS has no install referrer) opens
   that company on its first launch. Posts to this site (/api/tap), never to
   supabase.co directly: Safari's default Hide IP Address relays a request to
   another site, and the match needs the phone's real address. sendBeacon
   survives the jump to the store; it sends the company only, and the address
   and company are kept at most an hour (privacy policy, "Company links"). A
   failed or missing beacon just means the app opens on the plain Welcome. */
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
