"use client";

import { useEffect, useRef, useState } from "react";
import type { Application, Business, ManagedAccount } from "@/lib/corporate";
import { accountHealth, type Summary } from "@/lib/portalSummary";
import type { View } from "./Portal";

/* The portal's left sidebar (mockup "Sidebar", approved 2026-12-01): the
   business it shows, Home, the business's taxi companies (one account each),
   Settings, and the manager at the bottom with their menu. On a phone it folds
   into a top bar with a menu button. */
export default function Sidebar({
  businesses,
  business,
  onBusiness,
  accounts,
  applications,
  summaries,
  view,
  onView,
  name,
  email,
  onSignOut,
}: {
  businesses: Business[];
  business: Business | null;
  onBusiness: (id: string) => void;
  accounts: ManagedAccount[];
  applications: Application[];
  summaries: Record<string, Summary>;
  view: View;
  onView: (v: View) => void;
  name: string;
  email: string;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  const pick = (v: View) => {
    onView(v);
    setOpen(false);
    setMenu(false);
  };
  const companies = [...accounts].sort((a, b) => a.company_name.localeCompare(b.company_name));

  return (
    <aside className={`cp-sidebar${open ? " open" : ""}`}>
      <div className="cp-sb-top">
        <div className="cp-sb-brand">
          <span className="cp-sb-mark" aria-hidden="true">V</span>
          Vellon Corporate
        </div>
        <button
          className="cp-sb-toggle"
          aria-expanded={open}
          aria-controls="cp-sb-nav"
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>

      <div className="cp-sb-nav" id="cp-sb-nav">
        <label className="cp-sb-biz">
          <span className="cp-sb-biz-k">Business</span>
          <span className="cp-sb-biz-name">{business?.name ?? "Your business"}</span>
          {businesses.length > 1 && (
            <>
              <svg className="cp-sb-chev" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" /></svg>
              <select
                aria-label="Business"
                value={business?.id ?? ""}
                onChange={(e) => { onBusiness(e.target.value); setOpen(false); }}
              >
                {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </>
          )}
        </label>

        <button className={`cp-sb-item${view.kind === "home" ? " on" : ""}`} aria-current={view.kind === "home" ? "page" : undefined} onClick={() => pick({ kind: "home" })}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></svg>
          Home
        </button>

        <div className="cp-sb-head">Taxi companies</div>
        {companies.map((a) => {
          const s = summaries[a.account_id];
          const h = s ? accountHealth(a, s) : null;
          const on = view.kind === "account" && view.id === a.account_id;
          return (
            <button
              key={a.account_id}
              className={`cp-sb-item${on ? " on" : ""}`}
              aria-current={on ? "page" : undefined}
              onClick={() => pick({ kind: "account", id: a.account_id, tab: "rides" })}
            >
              <span className="cp-sb-dot" style={{ background: h?.dot ?? "var(--border-strong)" }} aria-hidden="true" />
              {companies.some((o) => o !== a && o.company_name === a.company_name) ? (
                <span className="cp-sb-grow cp-sb-two">
                  <span>{a.company_name}</span>
                  <span className="cp-sb-sub">{a.account_name}</span>
                </span>
              ) : (
                <span className="cp-sb-grow">{a.company_name}</span>
              )}
              {h?.note && <span className="cp-sr"> ({h.note})</span>}
              {(s?.requested ?? 0) > 0 && (
                <>
                  <span className="cp-count" aria-hidden="true">{s!.requested}</span>
                  <span className="cp-sr"> ({s!.requested} asking to join)</span>
                </>
              )}
            </button>
          );
        })}
        {applications.map((p) => (
          <button
            key={p.id}
            className={`cp-sb-item${view.kind === "apps" ? " on" : ""}`}
            onClick={() => pick({ kind: "apps" })}
          >
            <span className="cp-sb-dot cp-sb-ring" aria-hidden="true" />
            <span className="cp-sb-grow cp-sb-two">
              <span>{p.company_name}</span>
              <span className="cp-sb-sub">{p.status === "declined" ? "Not approved" : "Waiting for approval"}</span>
            </span>
          </button>
        ))}

        <div className="cp-sb-rule" />
        <button className={`cp-sb-item${view.kind === "settings" ? " on" : ""}`} aria-current={view.kind === "settings" ? "page" : undefined} onClick={() => pick({ kind: "settings" })}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
          Settings
        </button>

        <div className="cp-sb-fill" />
        <div className="cp-sb-me-wrap" ref={menuRef} onKeyDown={(e) => { if (e.key === "Escape") setMenu(false); }}>
          {menu && (
            <div className="cp-menu cp-sb-menu" role="menu" aria-label="Your profile">
              <div className="cp-menu-who">
                <b>{name}</b>
                <span>{email}</span>
              </div>
              <div className="cp-menu-rule" />
              <button role="menuitem" onClick={() => pick({ kind: "profile" })}>Your profile</button>
              <a role="menuitem" href="mailto:support@vellon.ca">Help</a>
              <button role="menuitem" onClick={onSignOut}>Sign out</button>
            </div>
          )}
          <button
            className={`cp-sb-me${view.kind === "profile" ? " on" : ""}`}
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}
          >
            <span className="cp-avatar" aria-hidden="true">{initials(name || email)}</span>
            <span className="cp-sb-grow cp-sb-two">
              <b>{name || email}</b>
              {name && <span className="cp-sb-sub">{email}</span>}
            </span>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" /></svg>
          </button>
        </div>
      </div>
    </aside>
  );
}

function initials(s: string): string {
  const parts = s.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}
