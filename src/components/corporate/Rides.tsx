"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  money,
  monthName,
  RIDE_STATE,
  deliveryNote,
  ridesCsv,
  zonedDate,
  type AccountRide,
  type AccountRides,
  type ManagedAccount,
  type StatementRow,
} from "@/lib/corporate";

/* The account's rides, read-only (portal redesign step 4, approved
   2026-12-01): Upcoming or Past, past rides over any date range (presets or a
   custom From/To, company clock), search, team, grouped by month with the
   month's statement, and a PDF (print) or CSV of exactly what's shown. No
   driver or car; the ride number is what a manager quotes to the taxi
   company. */

type Preset = "this_month" | "last_month" | "last_3" | "this_year" | "last_year" | "all" | "custom";
type Range = { preset: Preset; from: string; to: string };

const PAGE = 100;

// Calendar maths on company-local YYYY-MM-DD strings (UTC Date as a carrier).
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const firstOfMonth = (s: string, back = 0) => {
  const d = day(s);
  return ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1)));
};
const lastOfMonth = (s: string, back = 0) => {
  const d = day(s);
  return ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back + 1, 0)));
};

function presets(today: string, first: string | null): { id: Preset; label: string; from: string; to: string }[] {
  const y = Number(today.slice(0, 4));
  return [
    { id: "this_month", label: "This month", from: firstOfMonth(today), to: today },
    { id: "last_month", label: "Last month", from: firstOfMonth(today, 1), to: lastOfMonth(today, 1) },
    { id: "last_3", label: "Last 3 months", from: firstOfMonth(today, 2), to: today },
    { id: "this_year", label: `This year (${y})`, from: `${y}-01-01`, to: today },
    { id: "last_year", label: `Last year (${y - 1})`, from: `${y - 1}-01-01`, to: `${y - 1}-12-31` },
    {
      id: "all",
      label: first ? `All time (since ${zonedDate(first, "UTC", { month: "short", year: "numeric" })})` : "All time",
      from: first && first < today ? first : today,
      to: today,
    },
  ];
}

function period(from: string, to: string): string {
  const f = (s: string, year: boolean) => zonedDate(s, "UTC", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });
  if (from === to) return f(from, true);
  return from.slice(0, 4) === to.slice(0, 4) ? `${f(from, false)} – ${f(to, true)}` : `${f(from, true)} – ${f(to, true)}`;
}

function useClickAway(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, close]);
  return ref;
}

export default function Rides({
  supabase,
  account,
  statements,
  onStatement,
  initialRider,
}: {
  supabase: SupabaseClient;
  account: ManagedAccount;
  statements: StatementRow[];
  onStatement: (id: string) => void;
  // From People's "View their rides": their name goes in the search.
  initialRider?: string;
}) {
  const [range, setRange] = useState<Range | null>(null);
  const [data, setData] = useState<AccountRides | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"upcoming" | "past" | null>(initialRider ? "past" : null);
  const [search, setSearch] = useState(initialRider ?? "");
  const [team, setTeam] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [dlOpen, setDlOpen] = useState(false);
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [printing, setPrinting] = useState(false);
  const rangeRef = useClickAway(rangeOpen, () => setRangeOpen(false));
  const dlRef = useClickAway(dlOpen, () => setDlOpen(false));

  useEffect(() => {
    let alive = true;
    supabase
      .rpc("ba_account_rides", { p_account: account.account_id, p_from: range?.from ?? null, p_to: range?.to ?? null })
      .then(({ data: d, error: e }) => {
        if (!alive) return;
        if (e || !d?.ok) {
          setError(d?.reason === "bad_range" ? "The start date is after the end date." : "We couldn't load the rides. Refresh to try again.");
          return;
        }
        setError(null);
        setData(d as AccountRides);
        setShown(PAGE);
        setCustom((c) => (c.from ? c : { from: d.from, to: d.to }));
      });
    return () => {
      alive = false;
    };
  }, [supabase, account.account_id, range]);

  const tz = data?.time_zone ?? "UTC";
  const options = data ? presets(data.today, data.first_date) : [];
  const preset: Preset = range?.preset ?? "this_month";
  const rangeLabel = preset === "custom" && data ? period(data.from, data.to) : options.find((o) => o.id === preset)?.label ?? "This month";
  const tab = view ?? (data && data.upcoming.length > 0 ? "upcoming" : "past");

  const rows = useMemo(() => (data ? (tab === "upcoming" ? data.upcoming : data.past) : []), [data, tab]);
  const teams = useMemo(
    () => [...new Set([...(data?.upcoming ?? []), ...(data?.past ?? [])].map((r) => r.team).filter((t): t is string => !!t))].sort(),
    [data],
  );
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!team || r.team === team) &&
        (!q || [r.rider ?? "Former member", r.from, r.to, r.ride_ref].some((v) => v?.toLowerCase().includes(q))),
    );
  }, [rows, search, team]);

  const done = filtered.filter((r) => r.state === "done");
  const billed = done.reduce((n, r) => n + (r.total_cents ?? 0), 0);
  const cancelled = filtered.filter((r) => r.state === "cancelled").length;

  // Month groups in the company's clock, in list order.
  const visible = printing ? filtered : filtered.slice(0, shown);
  const groups = useMemo(() => {
    const out: { month: string; rows: AccountRide[] }[] = [];
    for (const r of visible) {
      const m = zonedDate(r.pickup_at, tz, { year: "numeric", month: "2-digit" }).slice(0, 7) + "-01";
      if (out.at(-1)?.month !== m) out.push({ month: m, rows: [] });
      out.at(-1)!.rows.push(r);
    }
    return out;
  }, [visible, tz]);
  // Whole-month figures for the group headers, not just the rows on screen.
  const monthTotals = useMemo(() => {
    const t: Record<string, { n: number; cents: number }> = {};
    for (const r of filtered) {
      // A delivery cancelled with a fee was charged (courier slice 11).
      if (r.state !== "done" && !r.cancel_fee) continue;
      const m = zonedDate(r.pickup_at, tz, { year: "numeric", month: "2-digit" }).slice(0, 7) + "-01";
      t[m] = { n: (t[m]?.n ?? 0) + 1, cents: (t[m]?.cents ?? 0) + (r.total_cents ?? 0) };
    }
    return t;
  }, [filtered, tz]);
  const statementFor = (month: string) => statements.find((s) => s.month.slice(0, 7) === month.slice(0, 7));

  // PDF: every matching row, then the browser's print (Save as PDF).
  useEffect(() => {
    if (!printing) return;
    const finish = () => setPrinting(false);
    window.addEventListener("afterprint", finish);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", finish);
    };
  }, [printing]);

  function downloadCsv() {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([ridesCsv(filtered, tz)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = tab === "upcoming" ? "rides-upcoming.csv" : `rides-${data.from}-to-${data.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function pick(p: Preset, from: string, to: string) {
    setRangeOpen(false);
    setView("past");
    setRange({ preset: p, from, to });
  }

  const who = account.business_name ?? account.account_name;

  return (
    <main className="cp-main cp-rides">
      <div className="cp-print-only cp-rides-printhead">
        <h1>{who} · rides with {account.company_name}</h1>
        <p>
          {tab === "upcoming" ? "Upcoming rides" : `Past rides · ${data ? period(data.from, data.to) : ""}`}
          {search.trim() ? ` · matching “${search.trim()}”` : ""}
          {team ? ` · team ${team}` : ""}
        </p>
      </div>

      <div className="cp-rides-bar cp-noprint">
        <div role="group" aria-label="Show" className="cp-seg">
          <button aria-pressed={tab === "upcoming"} onClick={() => setView("upcoming")}>
            Upcoming{data ? ` · ${data.upcoming.length}` : ""}
          </button>
          <button aria-pressed={tab === "past"} onClick={() => setView("past")}>Past</button>
        </div>

        {tab === "past" && (
          <div className="cp-pop-wrap" ref={rangeRef}>
            <button className="cp-btn cp-btn-icon" aria-haspopup="true" aria-expanded={rangeOpen} onClick={() => setRangeOpen((o) => !o)} disabled={!data}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
              {rangeLabel}
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
            </button>
            {rangeOpen && data && (
              <div className="cp-menu cp-pop cp-range-menu" aria-label="Date range">
                {options.map((o) => (
                  <button key={o.id} className={preset === o.id ? "cp-menu-on" : ""} aria-pressed={preset === o.id} onClick={() => pick(o.id, o.from, o.to)}>
                    {o.label}
                  </button>
                ))}
                <div className="cp-menu-rule" />
                <form
                  className="cp-range-custom"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (custom.from && custom.to) pick("custom", custom.from, custom.to);
                  }}
                >
                  <div className="cp-range-title">Custom range</div>
                  <div className="cp-range-fields">
                    <label>From<input type="date" className="cp-input" value={custom.from} max={data.today} onChange={(e) => setCustom({ ...custom, from: e.target.value })} required /></label>
                    <label>To<input type="date" className="cp-input" value={custom.to} max={data.today} onChange={(e) => setCustom({ ...custom, to: e.target.value })} required /></label>
                  </div>
                  <button className="cp-btn cp-btn-primary" disabled={!custom.from || !custom.to || custom.from > custom.to}>Show rides</button>
                </form>
              </div>
            )}
          </div>
        )}

        <input
          className="cp-input cp-rides-search"
          type="search"
          aria-label="Search rides"
          placeholder="Rider, address or ride number"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setShown(PAGE); }}
        />
        {teams.length > 0 && (
          <select className="cp-select cp-select-auto cp-rides-team" aria-label="Team" value={team} onChange={(e) => { setTeam(e.target.value); setShown(PAGE); }}>
            <option value="">All teams</option>
            {teams.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <div className="cp-grow" />
        <div className="cp-pop-wrap" ref={dlRef}>
          <button className="cp-btn cp-btn-icon" aria-haspopup="true" aria-expanded={dlOpen} onClick={() => setDlOpen((o) => !o)} disabled={!data}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14" /></svg>
            Download
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          {dlOpen && (
            <div className="cp-menu cp-pop cp-pop-right" aria-label="Download">
              <button onClick={() => { setDlOpen(false); setPrinting(true); }}>PDF (printable ride report)</button>
              <button onClick={() => { setDlOpen(false); downloadCsv(); }}>CSV (for a spreadsheet)</button>
            </div>
          )}
        </div>
      </div>
      <div className="cp-hint cp-noprint cp-rides-hint">Download gives a PDF (a printable ride report) or CSV of exactly what&apos;s shown.</div>

      {error && <div className="cp-banner" style={{ color: "var(--red)" }} role="alert">{error}</div>}

      {data && tab === "past" && (
        <div className="cp-rides-figs">
          <div><span>Rides</span><b>{done.length}</b></div>
          <div><span>Billed</span><b>{money(billed, account.currency)}</b></div>
          <div><span>Cancelled</span><b>{cancelled}</b></div>
          <div><span>Period</span><b>{period(data.from, data.to)}</b></div>
        </div>
      )}
      {data?.truncated && tab === "past" && (
        <div className="cp-banner">Showing the latest 5,000 rides in this range. Pick a shorter range to see the rest.</div>
      )}

      {data === null && !error ? (
        <div className="cp-card"><div className="cp-empty">Loading…</div></div>
      ) : filtered.length === 0 ? (
        <div className="cp-card">
          <div className="cp-empty">
            {rows.length > 0 ? "No rides match." : tab === "upcoming" ? "No rides booked." : "No rides in this period."}
          </div>
        </div>
      ) : (
        <div className="cp-card cp-rides-card">
          <div className="cp-table-wrap">
            <table className="cp-table cp-rides-table">
              <thead>
                <tr>
                  <th>Pickup</th><th>Rider</th><th>Team</th><th>From → To</th>
                  {tab === "upcoming" && <th>Status</th>}
                  <th className="cp-num">{tab === "upcoming" ? "Estimate" : "Total"}</th><th>Ride</th>
                </tr>
              </thead>
              {groups.map((g) => {
                const t = monthTotals[g.month];
                const st = tab === "past" ? statementFor(g.month) : undefined;
                return (
                  <tbody key={g.month}>
                    <tr className="cp-month-row">
                      <td colSpan={tab === "upcoming" ? 7 : 6}>
                        {monthName(g.month)}
                        {tab === "past" && ` · ${t?.n ?? 0} ${t?.n === 1 ? "ride" : "rides"} · ${money(t?.cents ?? 0, account.currency)}`}
                        {st && (
                          <>
                            {" · "}
                            <button className="cp-link cp-noprint" onClick={() => onStatement(st.id)}>Statement</button>
                          </>
                        )}
                      </td>
                    </tr>
                    {g.rows.map((r) => (
                      <tr key={r.id} className={r.state === "cancelled" ? "cp-void" : undefined}>
                        <td className="cp-nowrap">{zonedDate(r.pickup_at, tz, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                        <td>{r.rider ?? "Former member"}</td>
                        <td>{r.team ?? "—"}</td>
                        <td className="cp-route">
                          {r.state === "cancelled" ? "Cancelled" : `${r.from ?? "—"} → ${r.to ?? "—"}`}
                          {deliveryNote(r) && <div className="cp-sub">{deliveryNote(r)}</div>}
                        </td>
                        {tab === "upcoming" && (
                          <td>
                            <span className="cp-status cp-nowrap">
                              <span className="cp-dot" style={{ background: RIDE_STATE[r.state].color }} />
                              {RIDE_STATE[r.state].label}
                            </span>
                          </td>
                        )}
                        <td className="cp-num">{r.total_cents == null ? "—" : money(r.total_cents, account.currency)}</td>
                        <td className="cp-muted cp-nowrap cp-tabular">{r.ride_ref ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                );
              })}
            </table>
          </div>
        </div>
      )}
      {!printing && filtered.length > shown && (
        <button className="cp-btn cp-noprint cp-more" onClick={() => setShown((n) => n + PAGE)}>
          Show more ({filtered.length - shown} more)
        </button>
      )}
      <div className="cp-foot">
        Totals include the booking fee. Cancelled rides aren&apos;t billed, except a delivery cancelled after the driver set off.{tab === "upcoming" ? " Upcoming totals are estimates." : ""}
      </div>
    </main>
  );
}
