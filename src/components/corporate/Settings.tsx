"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Business } from "@/lib/corporate";
import { moneyWhole } from "@/lib/portalSummary";
import Managers from "./Managers";

/* The business's settings (mockup "Settings", approved 2026-12-01): its
   details, its spending limits at each taxi company, its managers.

   ONE NAME (migration 20261201020000): the business's name is the only name;
   every account it has at every taxi company shows it, on new rides and
   statements. A taxi company's admin can change it too. Issued statements and
   booked rides keep the name they were made with. */
export default function Settings({
  supabase,
  business,
  onBusinessSaved,
  currencyOf,
}: {
  supabase: SupabaseClient;
  business: Business;
  onBusinessSaved: () => void;
  currencyOf: (accountId: string) => string;
}) {
  return (
    <main className="cp-main cp-page">
      <h1 className="cp-page-title">Settings</h1>
      <BusinessDetails key={business.id} supabase={supabase} business={business} onSaved={onBusinessSaved} />
      <SpendingLimits key={`l-${business.id}`} supabase={supabase} businessId={business.id} currencyOf={currencyOf} />
      <Deliveries key={`d-${business.id}`} supabase={supabase} businessId={business.id} />
      <Managers key={`m-${business.id}`} supabase={supabase} businessId={business.id} businessName={business.name} />
    </main>
  );
}

const BUSINESS_REASONS: Record<string, string> = {
  name_taken: "A taxi company you ride with already has another account by that name. Try a different name.",
  bad_request: "Enter a name of 80 characters at most, an address of 300 at most and a phone of 40 at most.",
  forbidden: "You're no longer a manager of this business.",
};

function BusinessDetails({
  supabase,
  business,
  onSaved,
}: {
  supabase: SupabaseClient;
  business: Business;
  onSaved: () => void;
}) {
  const [name, setName] = useState(business.name);
  const [address, setAddress] = useState(business.billing_address ?? "");
  const [phone, setPhone] = useState(business.contact_phone ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const changed =
    name.trim() !== business.name ||
    address.trim() !== (business.billing_address ?? "") ||
    phone.trim() !== (business.contact_phone ?? "");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.rpc("ba_update_business", {
      p_business: business.id,
      p_name: name,
      p_address: address,
      p_phone: phone,
    });
    setBusy(false);
    if (error || !data?.ok) {
      setMsg({ ok: false, text: BUSINESS_REASONS[data?.reason] ?? "We couldn't save that. Try again." });
      return;
    }
    setMsg({ ok: true, text: "Saved." });
    onSaved();
  }

  return (
    <form className="cp-panel" onSubmit={save} aria-labelledby="cp-set-biz">
      <h2 id="cp-set-biz">Business</h2>
      <div>
        <label className="cp-label" htmlFor="cp-set-name">Name</label>
        <input id="cp-set-name" className="cp-input" style={{ maxWidth: 420 }} maxLength={80} required
          autoComplete="organization" value={name} onChange={(e) => { setName(e.target.value); setMsg(null); }} />
      </div>
      <div>
        <label className="cp-label" htmlFor="cp-set-addr">Billing address</label>
        <input id="cp-set-addr" className="cp-input" style={{ maxWidth: 520 }} maxLength={300}
          autoComplete="street-address" value={address} onChange={(e) => { setAddress(e.target.value); setMsg(null); }} />
      </div>
      <div>
        <label className="cp-label" htmlFor="cp-set-phone">Phone</label>
        <input id="cp-set-phone" className="cp-input" style={{ maxWidth: 240 }} maxLength={40} type="tel"
          autoComplete="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setMsg(null); }} />
      </div>
      <div className="cp-hint">
        A new name shows on future rides and statements at every taxi company. Statements already issued keep the name
        they were issued with.
      </div>
      <div className="cp-row-actions">
        <button className="cp-btn cp-btn-primary" disabled={busy || !name.trim() || !changed}>
          {busy ? "Saving…" : "Save"}
        </button>
        {msg && <span className={msg.ok ? "cp-muted" : "cp-error-inline"} role="status">{msg.text}</span>}
      </div>
    </form>
  );
}

type LimitRow = {
  account_id: string;
  company_name: string;
  account_status: string;
  billing_mode: string | null;
  company_monthly_limit_cents: number | null;
  manager_monthly_limit_cents: number | null;
  manager_ride_limit_cents: number | null;
};

// "$1,500", "1500.5", "75" -> cents; "" -> null (no limit); anything else -> NaN.
export function parseDollars(s: string): number | null {
  const t = s.replace(/[$£€,\s]/g, "");
  if (t === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(parseFloat(t) * 100);
}
const field = (cents: number | null, currency: string) => (cents == null ? "" : moneyWhole(cents, currency));

const LIMIT_REASONS: Record<string, string> = {
  bad_limit: "Limits must be more than $0.",
  forbidden: "You're no longer a manager of this account.",
};

/* The taxi company sets the monthly ceiling; the business chooses the most one
   ride can cost and may set a lower monthly limit of its own. One Save for the
   table; each changed row is saved with BOTH its values (the RPC writes both,
   and an empty field means no limit). */
function SpendingLimits({ supabase, businessId, currencyOf }: {
  supabase: SupabaseClient; businessId: string; currencyOf: (accountId: string) => string;
}) {
  const [rows, setRows] = useState<LimitRow[] | null>(null);
  const [draft, setDraft] = useState<Record<string, { monthly: string; ride: string }>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let alive = true;
    supabase.rpc("ba_business_limits", { p_business: businessId }).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setLoadError(true); setRows([]); return; }
      const list = (data ?? []) as LimitRow[];
      setRows(list);
      setDraft(Object.fromEntries(list.map((r) => [r.account_id, {
        monthly: field(r.manager_monthly_limit_cents, currencyOf(r.account_id)),
        ride: field(r.manager_ride_limit_cents, currencyOf(r.account_id)),
      }])));
    });
    return () => { alive = false; };
  }, [supabase, businessId]);

  const dirty = (r: LimitRow) => {
    const d = draft[r.account_id];
    return !!d && (d.monthly !== field(r.manager_monthly_limit_cents, currencyOf(r.account_id)) || d.ride !== field(r.manager_ride_limit_cents, currencyOf(r.account_id)));
  };
  const anyDirty = (rows ?? []).some(dirty);

  async function save() {
    if (!rows) return;
    const errs: Record<string, string> = {};
    const todo: { r: LimitRow; monthly: number | null; ride: number | null }[] = [];
    for (const r of rows.filter(dirty)) {
      const monthly = parseDollars(draft[r.account_id].monthly);
      const ride = parseDollars(draft[r.account_id].ride);
      if (Number.isNaN(monthly) || Number.isNaN(ride)) { errs[r.account_id] = "Enter an amount in dollars, like 75 or 1,500."; continue; }
      if (monthly === 0 || ride === 0) { errs[r.account_id] = LIMIT_REASONS.bad_limit; continue; }
      if (monthly != null && r.company_monthly_limit_cents != null && monthly > r.company_monthly_limit_cents) {
        errs[r.account_id] = `${r.company_name} allows up to ${moneyWhole(r.company_monthly_limit_cents, currencyOf(r.account_id))} a month.`;
        continue;
      }
      todo.push({ r, monthly, ride });
    }
    setBusy(true);
    setSaved(false);
    const done: Record<string, { monthly: number | null; ride: number | null }> = {};
    for (const { r, monthly, ride } of todo) {
      const { data, error } = await supabase.rpc("ba_set_manager_limits", {
        p_account: r.account_id, p_monthly_cents: monthly, p_ride_cents: ride,
      });
      if (error || !data?.ok) {
        errs[r.account_id] = data?.reason === "above_ceiling"
          ? `${r.company_name} lowered its monthly limit. Reload to see it.`
          : LIMIT_REASONS[data?.reason] ?? "We couldn't save this row. Try again.";
      } else {
        done[r.account_id] = { monthly, ride };
      }
    }
    // Saved rows take their new values in place (tidied, e.g. "1500" -> "$1,500");
    // a row that failed keeps what was typed, beside its message.
    setRows((cur) => (cur ?? []).map((r) => done[r.account_id]
      ? { ...r, manager_monthly_limit_cents: done[r.account_id].monthly, manager_ride_limit_cents: done[r.account_id].ride }
      : r));
    setDraft((d) => {
      const n = { ...d };
      for (const [id, v] of Object.entries(done)) n[id] = { monthly: field(v.monthly, currencyOf(id)), ride: field(v.ride, currencyOf(id)) };
      return n;
    });
    setBusy(false);
    setErrors(errs);
    if (Object.keys(errs).length === 0) setSaved(true);
  }

  const set = (id: string, key: "monthly" | "ride", value: string) => {
    setDraft((d) => ({ ...d, [id]: { ...d[id], [key]: value } }));
    setErrors((e) => { const n = { ...e }; delete n[id]; return n; });
    setSaved(false);
  };

  return (
    <section className="cp-panel" aria-labelledby="cp-set-lim">
      <div>
        <h2 id="cp-set-lim">Spending limits</h2>
        <p className="cp-panel-sub">
          The taxi company sets the monthly limit. You choose the most one ride can cost, and you can set a lower
          monthly limit of your own. Totals include the booking fee.
        </p>
      </div>
      {rows === null ? (
        <div className="cp-muted">Loading…</div>
      ) : loadError ? (
        <div className="cp-error-inline">We couldn&apos;t load your limits. Reload the page to try again.</div>
      ) : rows.length === 0 ? (
        <div className="cp-muted">No accounts yet. Limits appear here once a taxi company approves your business.</div>
      ) : (
        <>
          <div className="cp-table-wrap">
            <table className="cp-table cp-limits">
              <thead>
                <tr>
                  <th>Taxi company</th>
                  <th>Company&apos;s monthly limit</th>
                  <th>Your monthly limit</th>
                  <th>Most per ride</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.account_id}>
                    <td>
                      <span className="cp-who">{r.company_name}</span>
                      {errors[r.account_id] && <div className="cp-error-inline" role="alert">{errors[r.account_id]}</div>}
                    </td>
                    <td className={r.company_monthly_limit_cents == null ? "cp-muted" : undefined}>
                      {r.company_monthly_limit_cents == null ? "None set" : moneyWhole(r.company_monthly_limit_cents, currencyOf(r.account_id))}
                    </td>
                    <td>
                      <input className="cp-input cp-limit-input" inputMode="decimal" placeholder="No extra limit"
                        aria-label={`Your monthly limit at ${r.company_name}`}
                        aria-invalid={!!errors[r.account_id]}
                        value={draft[r.account_id]?.monthly ?? ""}
                        onChange={(e) => set(r.account_id, "monthly", e.target.value)} />
                    </td>
                    <td>
                      <input className="cp-input cp-limit-input cp-limit-ride" inputMode="decimal" placeholder="No limit"
                        aria-label={`Most per ride at ${r.company_name}`}
                        aria-invalid={!!errors[r.account_id]}
                        value={draft[r.account_id]?.ride ?? ""}
                        onChange={(e) => set(r.account_id, "ride", e.target.value)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cp-row-actions">
            <button type="button" className="cp-btn cp-btn-primary" disabled={busy || !anyDirty} onClick={save}>
              {busy ? "Saving…" : "Save limits"}
            </button>
            {saved && <span className="cp-muted" role="status">Saved.</span>}
          </div>
        </>
      )}
    </section>
  );
}

type DeliveryRow = {
  account_id: string;
  company_name: string;
  account_status: string;
  billing_mode: string | null;
  deliveries_enabled: boolean;
  courier_offered: boolean;
};

/* Courier slice 11b (mockup approved 2026-12-08): one switch per taxi company
   the business has an account with, on by default. Every account is listed;
   where the switch can't apply, the row says why. Saves on switch
   (ba_set_deliveries); deliveries already booked still go ahead. Deliveries
   are card per ride only for now (book-account-ride / guard_ride_delivery). */
function Deliveries({ supabase, businessId }: { supabase: SupabaseClient; businessId: string }) {
  const [rows, setRows] = useState<DeliveryRow[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let alive = true;
    supabase.rpc("ba_business_deliveries", { p_business: businessId }).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setLoadError(true); setRows([]); return; }
      setRows((data ?? []) as DeliveryRow[]);
    });
    return () => { alive = false; };
  }, [supabase, businessId]);

  async function toggle(r: DeliveryRow, on: boolean) {
    setBusy(r.account_id);
    setErrors((e) => { const n = { ...e }; delete n[r.account_id]; return n; });
    const { data, error } = await supabase.rpc("ba_set_deliveries", { p_account: r.account_id, p_enabled: on });
    setBusy(null);
    if (error || !data?.ok) {
      setErrors((e) => ({
        ...e,
        [r.account_id]: data?.reason === "forbidden"
          ? "You're no longer a manager of this account."
          : "We couldn't save this. Try again.",
      }));
      return;
    }
    setRows((cur) => (cur ?? []).map((x) => (x.account_id === r.account_id ? { ...x, deliveries_enabled: on } : x)));
  }

  // Why the switch can't apply to this account, or null when it can.
  const blocker = (r: DeliveryRow): string | null => {
    if (!r.courier_offered) return `${r.company_name} doesn't offer deliveries.`;
    if (r.account_status !== "active") return "This account is paused.";
    if (r.billing_mode !== "card") {
      return r.billing_mode == null
        ? `Billing isn't set up yet at ${r.company_name}.`
        : `Not with monthly billing yet. Ask ${r.company_name} to bill each trip to your card.`;
    }
    return null;
  };

  return (
    <section className="cp-panel" aria-labelledby="cp-set-del">
      <div>
        <h2 id="cp-set-del">Deliveries</h2>
        <p className="cp-panel-sub">
          Your people can send packages from the taxi app and bill them to your business, where the taxi company
          offers courier. A delivery is charged to the card on file, like a ride, and counts toward your spending
          limits. A package that can&apos;t be delivered comes back, and the return is billed too.
        </p>
      </div>
      {rows === null ? (
        <div className="cp-muted">Loading…</div>
      ) : loadError ? (
        <div className="cp-error-inline">We couldn&apos;t load this. Reload the page to try again.</div>
      ) : rows.length === 0 ? (
        <div className="cp-muted">No accounts yet. This appears once a taxi company approves your business.</div>
      ) : (
        <>
          <div className="cp-table-wrap">
            <table className="cp-table cp-limits">
              <thead>
                <tr>
                  <th>Taxi company</th>
                  <th>Deliveries</th>
                  <th aria-label="Notes"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const why = blocker(r);
                  return (
                    <tr key={r.account_id}>
                      <td><span className="cp-who">{r.company_name}</span></td>
                      <td>
                        {!r.courier_offered ? (
                          <span className="cp-muted">—</span>
                        ) : (
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                            <input
                              type="checkbox"
                              role="switch"
                              checked={r.deliveries_enabled}
                              disabled={!!why || busy === r.account_id}
                              aria-label={`Deliveries at ${r.company_name}`}
                              onChange={(e) => toggle(r, e.target.checked)}
                            />
                            <span className={why ? "cp-muted" : undefined}>{r.deliveries_enabled ? "On" : "Off"}</span>
                          </label>
                        )}
                      </td>
                      <td>
                        <span className="cp-muted">
                          {why ?? (r.deliveries_enabled
                            ? "Anyone on the account can send a package."
                            : "Nobody on the account can bill a delivery to it.")}
                        </span>
                        {errors[r.account_id] && <div className="cp-error-inline" role="alert">{errors[r.account_id]}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <span className="cp-muted">Changes save when you switch. Deliveries already booked still go ahead.</span>
        </>
      )}
    </section>
  );
}
