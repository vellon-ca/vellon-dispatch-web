"use client";

/* What the portal shell knows about each account of the business shown: the
   sidebar's dot and count, the account header, and Home all read it. It fans
   out the same ba_* reads the tabs use, one set per account; a business has a
   handful of accounts, so that stays cheap. */

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cardExpiresThisMonth,
  monthlyCardBlock,
  type AccountRide,
  type CardView,
  type ManagedAccount,
  type Member,
  type StatementRow,
} from "./corporate";

export type Usage = {
  used_cents: number;
  monthly_limit_cents: number | null;
  ride_limit_cents: number | null;
  month: string;
  billing_mode: CardView["billing_mode"];
};

export type Summary = {
  card: CardView | null;
  usage: Usage | null;
  /** People asking to join, waiting for a manager. */
  requested: number;
  requestedNames: string[];
  /** People on the account (joined). */
  people: number;
  /** ba_account_rides with no range: every upcoming ride and this month's past ones. */
  rides: AccountRide[] | null;
  timeZone: string | null;
  statements: StatementRow[];
};

async function load(supabase: SupabaseClient, id: string): Promise<Summary> {
  const [card, usage, members, rides, statements] = await Promise.all([
    supabase.rpc("ba_card_view", { p_account: id }),
    supabase.rpc("ba_account_usage", { p_account: id }),
    supabase.rpc("ba_list_members", { p_account: id }),
    supabase.rpc("ba_account_rides", { p_account: id }),
    supabase.rpc("ba_list_statements", { p_account: id }),
  ]);
  const list = (members.error ? [] : (members.data ?? [])) as Member[];
  const asking = list.filter((m) => m.status === "requested");
  return {
    card: !card.error && card.data?.ok ? (card.data as CardView) : null,
    usage: !usage.error && usage.data?.ok ? (usage.data as Usage) : null,
    requested: asking.length,
    requestedNames: asking.map((m) => m.name ?? m.phone ?? m.email ?? "Someone"),
    people: list.filter((m) => m.status === "active").length,
    rides: !rides.error && rides.data?.ok ? ([...rides.data.upcoming, ...rides.data.past] as AccountRide[]) : null,
    timeZone: !rides.error && rides.data?.ok ? (rides.data.time_zone as string) : (card.data?.time_zone ?? null),
    statements: !statements.error && statements.data?.ok ? (statements.data.statements as StatementRow[]) : [],
  };
}

export function useSummaries(supabase: SupabaseClient | null, ids: string[], version: number) {
  const [summaries, setSummaries] = useState<Record<string, Summary>>({});
  const [bump, setBump] = useState<{ id: string; n: number } | null>(null);
  const key = ids.join(",");

  useEffect(() => {
    if (!supabase || !key) return;
    let alive = true;
    for (const id of key.split(",")) {
      load(supabase, id).then((s) => {
        if (alive) setSummaries((all) => ({ ...all, [id]: s }));
      });
    }
    return () => {
      alive = false;
    };
  }, [supabase, key, version]);

  // One account again, after its card changed.
  useEffect(() => {
    if (!supabase || !bump) return;
    let alive = true;
    load(supabase, bump.id).then((s) => {
      if (alive) setSummaries((all) => ({ ...all, [bump.id]: s }));
    });
    return () => {
      alive = false;
    };
  }, [supabase, bump]);

  const refresh = useCallback((id: string) => setBump((b) => ({ id, n: (b?.n ?? 0) + 1 })), []);
  return { summaries, refresh };
}

export type Health = {
  /** The sidebar dot: green fine, amber needs a card, red declined, grey suspended. */
  dot: string;
  /** Only on an account billed to a card. */
  cardIssue: "no_card" | "declined" | "expired" | "expiring" | null;
  note: string;
};

/** Mirrors the old top bar's card dot (and the server's ba_monthly_charge_blocked). */
export function accountHealth(account: ManagedAccount, s: Summary): Health {
  const v = s.card;
  const cardMode = v?.billing_mode === "card" || v?.billing_mode === "card_monthly";
  if (v && cardMode) {
    if (v.reason === "no_card") return { dot: "var(--amber)", cardIssue: "no_card", note: "no card yet" };
    if (v.billing_mode === "card_monthly") {
      const block = monthlyCardBlock(v);
      if (block === "expired") return { dot: "var(--red)", cardIssue: "expired", note: "card expired" };
      if (block) return { dot: "var(--red)", cardIssue: "declined", note: "card declined" };
      if (cardExpiresThisMonth(v)) return { dot: "var(--amber)", cardIssue: "expiring", note: "card expires this month" };
    } else if (v.reason) {
      return { dot: "var(--red)", cardIssue: "declined", note: "card declined" };
    }
  }
  if (account.account_status === "suspended") return { dot: "var(--text-3)", cardIssue: null, note: "suspended" };
  return { dot: "var(--green)", cardIssue: null, note: "" };
}

export function billingLabel(mode: CardView["billing_mode"] | undefined): string | null {
  return mode === "invoice" ? "Monthly statement"
    : mode === "card" ? "Card, charged per ride"
    : mode === "card_monthly" ? "Card, charged monthly"
    : null;
}

export function moneyWhole(cents: number, currency: string): string {
  const digits = cents % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat("en-CA", {
    style: "currency", currency,
    ...(currency === "CAD" ? null : { currencyDisplay: "narrowSymbol" as const }),
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(cents / 100);
}
