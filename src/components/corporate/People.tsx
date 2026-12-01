"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatPhone, type ManagedAccount, type Member, type Team } from "@/lib/corporate";
import AddPeople from "./AddPeople";

/* One account's people (portal redesign step 2, approved 2026-12-01): who's
   asking to join, then everyone on the account with a ⋯ menu per person.
   Teams are filtered from one dropdown whose last item, Manage teams…, opens
   the add/rename/delete dialog (Victor's pick: teams live next to where
   they're used). */

type TeamFilter = "all" | "none" | string;
const MANAGE = "\u0000manage";

const STATUS: Record<Member["status"], { label: string; color: string; hollow?: boolean }> = {
  active: { label: "Active", color: "var(--green)" },
  invited: { label: "Invited", color: "var(--text-3)", hollow: true },
  requested: { label: "Asking to join", color: "var(--amber)" },
};

function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return `${Math.max(mins, 1)} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

const contact = (m: Member) =>
  m.status === "invited"
    ? formatPhone(m.pending_phone) || m.pending_email || ""
    : [formatPhone(m.phone), m.email].filter(Boolean).join(" · ");

const label = (m: Member) => m.name || formatPhone(m.pending_phone) || m.pending_email || formatPhone(m.phone) || m.email || "this person";

export default function People({
  supabase,
  account,
  onViewRides,
}: {
  supabase: SupabaseClient;
  account: ManagedAccount;
  onViewRides: (rider: string) => void;
}) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [teamFilter, setTeamFilter] = useState<TeamFilter>("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);
  const [menu, setMenu] = useState<{ id: string; anchor: HTMLButtonElement } | null>(null);
  const [removing, setRemoving] = useState<{ member: Member; rides: number | null } | null>(null);
  const [requestTeam, setRequestTeam] = useState<Record<string, string>>({});

  // Bumped to reload; the fetch sets state only once it resolves.
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from("account_teams").select("id, name").eq("account_id", account.account_id).order("name"),
      supabase.rpc("ba_list_members", { p_account: account.account_id }),
    ]).then(([t, m]) => {
      if (!alive) return;
      if (t.error || m.error) {
        setError("We couldn't load your people. Refresh to try again.");
        return;
      }
      setTeams((t.data ?? []) as Team[]);
      setMembers((m.data ?? []) as Member[]);
    });
    return () => {
      alive = false;
    };
  }, [supabase, account.account_id, version]);

  async function act(fn: string, args: Record<string, unknown>, failMsg: string) {
    setError(null);
    const { data, error: e } = await supabase.rpc(fn, args);
    if (e || !data?.ok) {
      setError(data?.reason === "name_taken" ? "There's already a team with that name." : failMsg);
      return false;
    }
    load();
    return true;
  }

  const requests = (members ?? []).filter((m) => m.status === "requested");
  const live = useMemo(() => (members ?? []).filter((m) => m.status !== "requested"), [members]);
  const listed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return live
      .filter((m) => teamFilter === "all" || (teamFilter === "none" ? !m.team_id : m.team_id === teamFilter))
      .filter((m) => {
        if (!q) return true;
        return [m.name, m.phone, m.email, m.pending_phone, m.pending_email]
          .filter(Boolean)
          .some((v) => (v as string).toLowerCase().includes(q) || (digits !== "" && (v as string).replace(/\D/g, "").includes(digits)));
      });
  }, [live, search, teamFilter]);

  const counts = useMemo(() => {
    const per: Record<string, number> = {};
    for (const m of live) if (m.team_id) per[m.team_id] = (per[m.team_id] ?? 0) + 1;
    return {
      all: live.length,
      none: live.filter((m) => !m.team_id).length,
      per,
      active: live.filter((m) => m.status === "active").length,
      invited: live.filter((m) => m.status === "invited").length,
    };
  }, [live]);

  // A deleted team can't stay the filter.
  const filter: TeamFilter = teamFilter === "all" || teamFilter === "none" || teams.some((t) => t.id === teamFilter) ? teamFilter : "all";
  const teamName = (id: string | null) => (id ? teams.find((t) => t.id === id)?.name ?? "—" : "No team");

  async function approve(m: Member) {
    const team = requestTeam[m.id];
    if (team) {
      const { error: e } = await supabase.rpc("ba_update_member", { p_member: m.id, p_team: team });
      if (e) {
        setError("We couldn't set the team.");
        return;
      }
    }
    await act("ba_staff_decide", { p_member: m.id, p_action: "approve" }, "We couldn't approve that request.");
  }

  // Their booked rides on the account will need another way to pay
  // (mgcj-app business-accounts-design.md §14), so the dialog counts them.
  async function askRemove(m: Member) {
    setRemoving({ member: m, rides: m.status === "active" ? null : 0 });
    if (m.status !== "active") return;
    const { data, error: e } = await supabase.rpc("ba_exit_impact", { p_account: account.account_id, p_member: m.id });
    setRemoving((r) => (r && r.member.id === m.id ? { member: m, rides: e ? -1 : (data ?? []).length } : r));
  }

  async function confirmRemove() {
    if (!removing) return;
    const ok = await act("ba_staff_decide", { p_member: removing.member.id, p_action: "remove" }, "We couldn't remove them.");
    if (ok) setRemoving(null);
  }

  const setTeam = (m: Member, value: string | null) =>
    act(
      "ba_update_member",
      value ? { p_member: m.id, p_team: value } : { p_member: m.id, p_clear_team: true },
      "We couldn't change the team.",
    );
  const setRole = (m: Member, booker: boolean) =>
    act("ba_update_member", { p_member: m.id, p_role: booker ? "booker" : "rider" }, "We couldn't change that.");

  const menuMember = menu ? live.find((m) => m.id === menu.id) ?? null : null;

  return (
    <main className="cp-main">
      {account.account_status === "suspended" && (
        <div className="cp-banner">
          <span className="cp-dot" style={{ background: "var(--amber)" }} />
          {account.company_name} has paused this account. Nobody can bill rides to it until they turn it back on.
        </div>
      )}
      {error && <div className="cp-banner" style={{ color: "var(--red)" }} role="alert">{error}</div>}

      {requests.length > 0 && (
        <section className="cp-card" aria-labelledby="cp-asking">
          <div className="cp-card-head">
            <h2 id="cp-asking" className="cp-card-title">Asking to join · {requests.length}</h2>
          </div>
          {requests.map((m) => (
            <div key={m.id} className="cp-row cp-ask">
              <div className="cp-ask-who">
                <div className="cp-who">{m.name ?? "Unnamed"}</div>
                <div className="cp-who-sub">
                  {[formatPhone(m.phone), m.email, `used the invite link ${ago(m.created_at)}`].filter(Boolean).join(" · ")}
                </div>
              </div>
              <select
                className="cp-select cp-select-sm cp-select-auto"
                aria-label={`Team for ${m.name ?? "this person"}`}
                value={requestTeam[m.id] ?? ""}
                onChange={(e) => setRequestTeam({ ...requestTeam, [m.id]: e.target.value })}
              >
                <option value="">Team: none</option>
                {teams.map((t) => <option key={t.id} value={t.id}>Team: {t.name}</option>)}
              </select>
              <button className="cp-btn cp-btn-sm" onClick={() => act("ba_staff_decide", { p_member: m.id, p_action: "decline" }, "We couldn't decline that request.")}>Decline</button>
              <button className="cp-btn cp-btn-sm cp-btn-primary" onClick={() => approve(m)}>Approve</button>
            </div>
          ))}
        </section>
      )}

      <div className="cp-people-bar">
        <div className="cp-filters">
          <input
            className="cp-input cp-search"
            type="search"
            aria-label="Search people"
            placeholder="Name, phone or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="cp-select cp-select-sm cp-select-auto"
            aria-label="Team"
            value={filter}
            onChange={(e) => (e.target.value === MANAGE ? setManaging(true) : setTeamFilter(e.target.value))}
          >
            <option value="all">All teams · {counts.all}</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name} · {counts.per[t.id] ?? 0}</option>)}
            <option value="none">No team · {counts.none}</option>
            <option disabled>──────────</option>
            <option value={MANAGE}>Manage teams…</option>
          </select>
        </div>
        <span className="cp-muted cp-people-count">
          {members === null ? "Loading…" : `${counts.active} active · ${counts.invited} invited`}
        </span>
        <button className="cp-btn cp-btn-primary" onClick={() => setAdding(true)}>Add people</button>
      </div>

      <section className="cp-card">
        {members === null ? (
          <div className="cp-empty">Loading…</div>
        ) : listed.length === 0 ? (
          <div className="cp-empty">
            {counts.all === 0 ? "Nobody yet. Add people by phone or email, or share your invite link." : "Nobody matches."}
          </div>
        ) : (
          <div className="cp-table-wrap">
            <table className="cp-table">
              <thead>
                <tr>
                  <th>Name</th><th>Phone or email</th><th>Team</th><th>Can</th><th>Status</th>
                  <th className="cp-menu-col"><span className="cp-sr">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {listed.map((m) => (
                  <tr key={m.id}>
                    <td className={m.status === "invited" ? "cp-muted" : "cp-who"}>
                      {m.status === "invited" ? "Not signed up yet" : m.name ?? "Unnamed"}
                    </td>
                    <td className="cp-contact">{contact(m) || "—"}</td>
                    <td>{teamName(m.team_id)}</td>
                    <td>{m.role === "booker" ? "Ride, book for others" : "Ride"}</td>
                    <td>
                      <span className="cp-status cp-nowrap">
                        <span
                          className="cp-dot"
                          style={STATUS[m.status].hollow ? { background: "none", boxShadow: `inset 0 0 0 1.5px ${STATUS[m.status].color}` } : { background: STATUS[m.status].color }}
                        />
                        {STATUS[m.status].label}
                      </span>
                    </td>
                    <td className="cp-menu-col">
                      <button
                        className={`cp-kebab ${menu?.id === m.id ? "on" : ""}`}
                        aria-label={`Actions for ${label(m)}`}
                        aria-haspopup="menu"
                        aria-expanded={menu?.id === m.id}
                        onClick={(e) => {
                          const anchor = e.currentTarget;
                          setMenu((cur) => (cur?.id === m.id ? null : { id: m.id, anchor }));
                        }}
                      >
                        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                          <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className="cp-foot">
        {account.company_name}{" "}can see this list and can add people when you ask them to.
      </div>

      {menu && menuMember && (
        <PersonMenu
          key={menu.id}
          member={menuMember}
          anchor={menu.anchor}
          teams={teams}
          onClose={() => setMenu(null)}
          onTeam={(id) => setTeam(menuMember, id)}
          onRole={(booker) => setRole(menuMember, booker)}
          onRides={() => onViewRides(menuMember.name ?? "")}
          onRemove={() => askRemove(menuMember)}
        />
      )}

      {removing && (
        <RemoveDialog
          member={removing.member}
          rides={removing.rides}
          businessAccount={account.account_name}
          company={account.company_name}
          onKeep={() => setRemoving(null)}
          onRemove={confirmRemove}
        />
      )}

      {managing && (
        <ManageTeams
          supabase={supabase}
          accountId={account.account_id}
          teams={teams}
          counts={counts.per}
          onChanged={load}
          onClose={() => setManaging(false)}
        />
      )}

      {adding && (
        <AddPeople
          supabase={supabase}
          account={account}
          teams={teams}
          defaultTeam={filter !== "all" && filter !== "none" ? filter : ""}
          onClose={() => setAdding(false)}
          onDone={load}
        />
      )}
    </main>
  );
}

/* The ⋯ menu. Fixed to the button's place on screen so the table's
   horizontal scroll box can't clip it; Change team swaps the menu's items for
   the team list rather than opening a flyout. */
function PersonMenu({
  member,
  anchor,
  teams,
  onClose,
  onTeam,
  onRole,
  onRides,
  onRemove,
}: {
  member: Member;
  anchor: HTMLButtonElement;
  teams: Team[];
  onClose: () => void;
  onTeam: (id: string | null) => void;
  onRole: (booker: boolean) => void;
  onRides: () => void;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pane, setPane] = useState<"main" | "team">("main");
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const w = ref.current?.offsetWidth ?? 240;
      const h = ref.current?.offsetHeight ?? 200;
      const below = r.bottom + 6;
      const top = below + h > window.innerHeight - 8 ? Math.max(8, r.top - 6 - h) : below;
      setPos({ top, left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, pane]);

  // Focus waits for the first placement: a hidden menu can't take focus.
  const placed = pos !== null;
  useEffect(() => {
    if (placed) ref.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
  }, [pane, placed]);

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [anchor, onClose]);

  const close = () => {
    onClose();
    anchor.focus();
  };
  const pick = (fn: () => void) => {
    close();
    fn();
  };

  function keys(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      if (pane === "team") setPane("main");
      else close();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem],[role=menuitemradio]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  const invited = member.status === "invited";
  return (
    <div
      ref={ref}
      className="cp-menu cp-person-menu"
      role="menu"
      aria-label={`Actions for ${label(member)}`}
      style={pos ? { top: pos.top, left: pos.left } : { visibility: "hidden" }}
      onKeyDown={keys}
    >
      {pane === "main" ? (
        <>
          <button role="menuitem" className="cp-menu-next" onClick={() => setPane("team")}>
            Change team <span aria-hidden="true">›</span>
          </button>
          <button role="menuitem" onClick={() => pick(() => onRole(member.role !== "booker"))}>
            {member.role === "booker" ? "Stop them booking for others" : "Let them book for others"}
          </button>
          {!invited && (
            <button role="menuitem" onClick={() => pick(onRides)}>View their rides</button>
          )}
          <div className="cp-menu-rule" />
          <button role="menuitem" className="cp-menu-danger" onClick={() => pick(onRemove)}>
            {invited ? "Cancel invite…" : "Remove from account…"}
          </button>
        </>
      ) : (
        <>
          <button role="menuitem" className="cp-menu-back" onClick={() => setPane("main")}>
            <span aria-hidden="true">‹</span> Team
          </button>
          <div className="cp-menu-rule" />
          {[...teams.map((t) => ({ id: t.id as string | null, name: t.name })), { id: null, name: "No team" }].map((t) => {
            const on = (member.team_id ?? null) === t.id;
            return (
              <button
                key={t.id ?? "none"}
                role="menuitemradio"
                aria-checked={on}
                className={on ? "cp-menu-on" : ""}
                onClick={() => pick(() => { if (!on) onTeam(t.id); })}
              >
                {t.name}
              </button>
            );
          })}
        </>
      )}
    </div>
  );
}

function RemoveDialog({
  member,
  rides,
  businessAccount,
  company,
  onKeep,
  onRemove,
}: {
  member: Member;
  rides: number | null;
  businessAccount: string;
  company: string;
  onKeep: () => void;
  onRemove: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const invited = member.status === "invited";
  const who = label(member);
  const first = member.name?.split(" ")[0] || "They";
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onKeep();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onKeep]);

  return (
    <div className="cp-scrim" role="dialog" aria-modal="true" aria-labelledby="cp-remove-title" onClick={(e) => e.target === e.currentTarget && onKeep()}>
      <div className="cp-dialog">
        <h2 id="cp-remove-title">{invited ? `Cancel the invite to ${who}?` : `Remove ${who}?`}</h2>
        {invited ? (
          <p>The invite disappears from their app. You can invite them again later.</p>
        ) : (
          <p>
            {first} can&apos;t bill rides to {businessAccount} at {company} any more.
            {rides === null ? (
              " Checking their booked rides…"
            ) : rides === -1 ? (
              " We couldn't check their booked rides. Any on the account will need another way to pay."
            ) : rides > 0 ? (
              <>
                {" "}<b>{rides === 1 ? "1 booked ride" : `${rides} booked rides`}</b>{" "}
                {rides === 1 ? "moves" : "move"} to their own payment, or {rides === 1 ? "is" : "are"} cancelled before pickup
                if they don&apos;t choose one. Adding them back before then keeps {rides === 1 ? "it" : "them"} on the account.
              </>
            ) : (
              " They have no booked rides on the account."
            )}
          </p>
        )}
        <div className="cp-actions">
          <button className="cp-btn" autoFocus onClick={onKeep}>Keep</button>
          <button
            className="cp-btn cp-btn-destructive"
            disabled={busy || rides === null}
            onClick={async () => { setBusy(true); await onRemove(); setBusy(false); }}
          >
            {invited ? "Cancel invite" : "Remove"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ManageTeams({
  supabase,
  accountId,
  teams,
  counts,
  onChanged,
  onClose,
}: {
  supabase: SupabaseClient;
  accountId: string;
  teams: Team[];
  counts: Record<string, number>;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  async function run(fn: string, args: Record<string, unknown>, failMsg: string) {
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase.rpc(fn, args);
    setBusy(false);
    if (e || !data?.ok) {
      setError(data?.reason === "name_taken" ? "There's already a team with that name." : failMsg);
      return false;
    }
    onChanged();
    return true;
  }

  return (
    <div className="cp-scrim" role="dialog" aria-modal="true" aria-labelledby="cp-teams-title" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cp-dialog">
        <h2 id="cp-teams-title">Teams</h2>
        <p>Each ride is stamped with the rider&apos;s team, so your monthly statement splits by team.</p>
        <form
          className="cp-team-add"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            if (await run("ba_save_team", { p_account: accountId, p_team: null, p_name: name.trim() }, "We couldn't add that team.")) setName("");
          }}
        >
          <input className="cp-input" aria-label="New team name" placeholder="New team name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="cp-btn" disabled={busy || !name.trim()}>Add</button>
        </form>
        {error && <div className="cp-error" role="alert">{error}</div>}
        <div className="cp-team-list">
          {teams.length === 0 && <div className="cp-hint">No teams yet.</div>}
          {teams.map((t) => {
            const n = counts[t.id] ?? 0;
            if (renaming?.id === t.id)
              return (
                <form
                  key={t.id}
                  className="cp-team-line"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!renaming.name.trim()) return;
                    if (await run("ba_save_team", { p_account: accountId, p_team: t.id, p_name: renaming.name.trim() }, "We couldn't rename that team.")) setRenaming(null);
                  }}
                >
                  <input className="cp-input" aria-label={`New name for ${t.name}`} autoFocus maxLength={60} value={renaming.name} onChange={(e) => setRenaming({ id: t.id, name: e.target.value })} />
                  <button type="button" className="cp-link cp-link-muted" onClick={() => setRenaming(null)}>Cancel</button>
                  <button className="cp-btn cp-btn-sm" disabled={busy}>Save</button>
                </form>
              );
            if (deleting === t.id)
              return (
                <div key={t.id} className="cp-team-line">
                  <span className="cp-team-name">
                    Delete {t.name}?{" "}
                    <span className="cp-hint">{n === 0 ? "Nobody is on it." : `${n === 1 ? "1 person moves" : `${n} people move`} to No team.`}</span>
                  </span>
                  <button className="cp-link cp-link-muted" onClick={() => setDeleting(null)}>Keep</button>
                  <button
                    className="cp-btn cp-btn-sm cp-btn-destructive"
                    disabled={busy}
                    onClick={async () => { if (await run("ba_delete_team", { p_team: t.id }, "We couldn't delete that team.")) setDeleting(null); }}
                  >
                    Delete
                  </button>
                </div>
              );
            return (
              <div key={t.id} className="cp-team-line">
                <span className="cp-team-name">{t.name} <span className="cp-hint">· {n === 1 ? "1 person" : `${n} people`}</span></span>
                <button className="cp-link cp-link-muted" onClick={() => { setDeleting(null); setRenaming({ id: t.id, name: t.name }); }}>Rename</button>
                <button className="cp-link cp-btn-danger" onClick={() => { setRenaming(null); setDeleting(t.id); }}>Delete</button>
              </div>
            );
          })}
        </div>
        <div className="cp-actions">
          <button className="cp-btn cp-btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
