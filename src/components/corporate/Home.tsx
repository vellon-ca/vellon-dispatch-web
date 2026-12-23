"use client";

import {
  chargeStatus,
  money,
  monthName,
  zonedDate,
  type AccountRide,
  type Application,
  type Business,
  type ManagedAccount,
} from "@/lib/corporate";
import { accountHealth, billingLabel, moneyWhole, type Summary } from "@/lib/portalSummary";
import type { View } from "./Portal";

/* Home, the portal's first screen (mockup "Portal home", approved 2026-12-01):
   what needs the manager, this month at each taxi company, and the next
   rides. Times are on each taxi company's clock. */
export default function Home({
  business,
  accounts,
  closed = [],
  applications,
  summaries,
  onView,
  onStatement,
}: {
  business: Business | null;
  accounts: ManagedAccount[];
  /** Accounts the taxi company closed: their statements stay readable. */
  closed?: ManagedAccount[];
  applications: Application[];
  summaries: Record<string, Summary>;
  onView: (v: View) => void;
  onStatement: (accountId: string, statementId: string) => void;
}) {
  const companies = [...accounts].sort((a, b) => a.company_name.localeCompare(b.company_name));
  const loading = companies.some((a) => !summaries[a.account_id]);
  const tz = companies.map((a) => summaries[a.account_id]?.timeZone).find(Boolean) ?? null;
  const today = tz ? zonedDate(new Date().toISOString(), tz, { weekday: "long", month: "long", day: "numeric" }) : "";

  // ── needs your attention
  type Item = { key: string; dot: string; company: string; text: string; action: string; go: () => void };
  const items: Item[] = [];
  for (const a of companies) {
    const s = summaries[a.account_id];
    if (!s) continue;
    const h = accountHealth(a, s);
    const billing = () => onView({ kind: "account", id: a.account_id, tab: "billing" });
    if (h.cardIssue === "no_card") {
      items.push({ key: a.account_id + "card", dot: "var(--amber)", company: a.company_name, text: `No card on file. Your people can't book with ${a.company_name} until a card is added.`, action: "Add a card", go: billing });
    } else if (h.cardIssue === "declined") {
      items.push({ key: a.account_id + "card", dot: "var(--red)", company: a.company_name, text: "The card on file was declined.", action: "Fix the card", go: billing });
    } else if (h.cardIssue === "expired") {
      items.push({ key: a.account_id + "card", dot: "var(--red)", company: a.company_name, text: "The card on file has expired. New rides can't be booked until it's replaced.", action: "Replace the card", go: billing });
    } else if (h.cardIssue === "expiring") {
      items.push({ key: a.account_id + "card", dot: "var(--amber)", company: a.company_name, text: "The card on file expires this month, before next month's statement is charged.", action: "Update the card", go: billing });
    }
    if (s.requested > 0) {
      items.push({
        key: a.account_id + "req", dot: "var(--text)", company: a.company_name,
        text: s.requested === 1 ? `${s.requestedNames[0]} asked to join the account.` : `${s.requested} people asked to join the account.`,
        action: "Review", go: () => onView({ kind: "account", id: a.account_id, tab: "people" }),
      });
    }
    for (const st of s.statements) {
      if (st.status !== "owing" && st.status !== "part_paid") continue;
      // A monthly card charge still to come is not the manager's to act on.
      const charge = chargeStatus(st);
      if (charge && st.charge_state === "scheduled") continue;
      const due = st.total_cents - st.paid_cents;
      items.push({
        key: st.id, dot: st.charge_state === "declined" ? "var(--red)" : "var(--text)", company: a.company_name,
        text: st.charge_state === "declined"
          ? `${monthName(st.month)} statement: the charge to your card was declined.`
          : `${monthName(st.month)} statement: ${money(due, a.currency)} to pay.`,
        action: "View statement", go: () => onStatement(a.account_id, st.id),
      });
    }
  }
  for (const p of applications) {
    items.push({
      key: p.id, dot: "var(--text-3)", company: p.company_name,
      text: p.status === "declined" ? "Your application wasn't approved." : "Your application is waiting for the taxi company's approval.",
      action: "View", go: () => onView({ kind: "apps" }),
    });
  }

  // ── next rides, soonest first, across the taxi companies
  const next: (AccountRide & { company: string; tz: string })[] = companies
    .flatMap((a) => {
      const s = summaries[a.account_id];
      return (s?.rides ?? [])
        .filter((r) => r.state === "booked" || r.state === "in_progress")
        .map((r) => ({ ...r, company: a.company_name, tz: s?.timeZone ?? "UTC" }));
    })
    .sort((x, y) => x.pickup_at.localeCompare(y.pickup_at))
    .slice(0, 6);
  const monthLabel = (() => {
    const m = companies.map((a) => summaries[a.account_id]?.usage?.month).find(Boolean);
    return m ? `${monthName(m).split(" ")[0]} so far` : "This month";
  })();

  return (
    <main className="cp-main cp-home">
      <header className="cp-home-head">
        {today && <div className="cp-muted">{today}</div>}
        <h1>{business?.name ?? "Your business"}</h1>
      </header>

      {items.length > 0 && (
        <section aria-labelledby="cp-att" className="cp-sec">
          <h2 id="cp-att">Needs your attention</h2>
          <div className="cp-list">
            {items.map((i) => (
              <div key={i.key} className="cp-list-row">
                <span className="cp-dot" style={{ background: i.dot }} aria-hidden="true" />
                <span className="cp-sb-grow"><b>{i.company}</b> · {i.text}</span>
                <button className="cp-btn cp-btn-sm" onClick={i.go}>{i.action}</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {companies.length > 0 && (
        <section aria-labelledby="cp-mo" className="cp-sec">
          <h2 id="cp-mo">{monthLabel}</h2>
          <div className="cp-month-grid">
            {companies.map((a) => {
              const s = summaries[a.account_id];
              const u = s?.usage;
              const h = s ? accountHealth(a, s) : null;
              const pct = u?.monthly_limit_cents ? Math.min(100, (u.used_cents / u.monthly_limit_cents) * 100) : null;
              const done = (s?.rides ?? []).filter((r) => r.state === "done").length;
              const upcoming = (s?.rides ?? []).filter((r) => r.state === "booked").length;
              return (
                <button key={a.account_id} className="cp-month" onClick={() => onView({ kind: "account", id: a.account_id, tab: "rides" })}>
                  <span className="cp-month-top">
                    <b>{a.company_name}</b>
                    <span className="cp-muted">{billingLabel(u?.billing_mode ?? s?.card?.billing_mode)}</span>
                  </span>
                  <span className="cp-month-fig">
                    <b>{u ? money(u.used_cents, a.currency) : "…"}</b>
                    <span className="cp-muted">{u?.monthly_limit_cents ? `of ${moneyWhole(u.monthly_limit_cents, a.currency)} limit` : u ? "no limit set" : ""}</span>
                  </span>
                  {pct != null && (
                    <span className="cp-meter" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
                  )}
                  {h?.cardIssue && (
                    <span className="cp-month-warn">
                      <span className="cp-dot" style={{ background: h.dot }} aria-hidden="true" />
                      {h.cardIssue === "no_card" ? "Booking paused: no card"
                        : h.cardIssue === "expiring" ? "Card expires this month"
                        : h.cardIssue === "expired" ? "Booking paused: card expired"
                        : "Booking paused: card declined"}
                    </span>
                  )}
                  {a.account_status === "suspended" && (
                    <span className="cp-month-warn">
                      <span className="cp-dot" style={{ background: "var(--text-3)" }} aria-hidden="true" />
                      Suspended by the taxi company
                    </span>
                  )}
                  <span className="cp-month-stats">
                    <span><b>{s ? done : "–"}</b> rides</span>
                    <span><b>{s ? upcoming : "–"}</b> upcoming</span>
                    <span><b>{s ? s.people : "–"}</b> people</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {closed.length > 0 && (
        <section aria-labelledby="cp-closed" className="cp-sec">
          <h2 id="cp-closed">Closed accounts</h2>
          <div className="cp-list">
            {closed.map((a) => (
              <div key={a.account_id} className="cp-list-row">
                <span className="cp-dot" style={{ background: "var(--text-3)" }} aria-hidden="true" />
                <span className="cp-sb-grow">
                  <b>{a.company_name}</b> · Closed by {a.company_name}.{" "}
                  {(a.owing_cents ?? 0) > 0
                    ? `Balance owing ${money(a.owing_cents ?? 0, a.currency)}: pay ${a.company_name} as on your statements.`
                    : "Nothing owing."}
                </span>
                <button className="cp-btn cp-btn-sm" onClick={() => onView({ kind: "closed", id: a.account_id })}>
                  Statements
                </button>
              </div>
            ))}
          </div>
          <p className="cp-muted" style={{ margin: 0 }}>
            A closed account can&apos;t be reopened. To ride with that company on account again, apply through its link.
          </p>
        </section>
      )}

      {companies.length > 0 && (
        <section aria-labelledby="cp-up" className="cp-sec">
          <h2 id="cp-up">Next rides</h2>
          {next.length === 0 ? (
            <div className="cp-list"><div className="cp-empty">{loading ? "Loading…" : "No rides booked."}</div></div>
          ) : (
            <div className="cp-list cp-table-wrap">
              <table className="cp-table" style={{ minWidth: 640 }}>
                <thead>
                  <tr><th>Pickup</th><th>Rider</th><th>Route</th><th>Company</th></tr>
                </thead>
                <tbody>
                  {next.map((r) => (
                    <tr key={r.id}>
                      <td className="cp-nowrap">{when(r.pickup_at, r.tz)}</td>
                      <td>{r.rider ?? "Former member"}</td>
                      <td className="cp-muted">{[r.from, r.to].filter(Boolean).join(" → ")}</td>
                      <td>{r.company}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}

// "Today, 6:40 PM", "Tomorrow, 6:15 AM", else "Thu, Dec 3, 9:00 AM", all on
// the taxi company's clock.
function when(iso: string, tz: string): string {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
  const now = new Date();
  const time = zonedDate(iso, tz, { hour: "numeric", minute: "2-digit" });
  if (day(new Date(iso)) === day(now)) return `Today, ${time}`;
  if (day(new Date(iso)) === day(new Date(now.getTime() + 864e5))) return `Tomorrow, ${time}`;
  return zonedDate(iso, tz, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
