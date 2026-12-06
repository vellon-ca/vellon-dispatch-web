"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type BizManager = {
  id: string;
  email: string;
  name: string | null;
  invite_sent_at: string | null;
  last_sign_in_at: string | null;
  is_me: boolean;
};

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

const REASONS: Record<string, string> = {
  bad_email: "That doesn't look like an email address.",
  already_manager: "They're already a manager.",
  email_unavailable: "This email signs in to a taxi company's dispatch dashboard, so it can't be a manager. Use a different address.",
  last_manager: "A business always keeps one manager. Add someone else first.",
};

/* The business's managers (Settings board, approved 2026-12-01): they run
   every account it has, with every taxi company. Any of them adds another (by
   email; they get an invite) or removes one through the row's ⋯ menu. */
export default function Managers({
  supabase,
  businessId,
  businessName,
}: {
  supabase: SupabaseClient;
  businessId: string;
  businessName: string;
}) {
  const [list, setList] = useState<BizManager[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<{ id: string; anchor: HTMLButtonElement } | null>(null);
  const [removing, setRemoving] = useState<BizManager | null>(null);
  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);

  useEffect(() => {
    let alive = true;
    supabase.rpc("ba_list_business_managers", { p_business: businessId }).then(({ data }) => {
      if (alive) setList((data ?? []) as BizManager[]);
    });
    return () => { alive = false; };
  }, [supabase, businessId, version]);

  async function remove(m: BizManager) {
    setError(null);
    const { data, error: e2 } = await supabase.rpc("ba_remove_business_manager", { p_manager: m.id });
    setRemoving(null);
    if (e2 || !data?.ok) {
      setError(REASONS[data?.reason] ?? "We couldn't remove them. Try again.");
      return;
    }
    if (m.is_me) window.location.reload();
    else load();
  }

  const menuFor = list?.find((m) => m.id === menu?.id);
  const status = (m: BizManager) =>
    m.last_sign_in_at
      ? `last signed in ${day(m.last_sign_in_at)}`
      : m.invite_sent_at
        ? `invited ${day(m.invite_sent_at)}, hasn't signed in`
        : "invited, hasn't signed in";

  return (
    <section className="cp-panel" aria-labelledby="cp-set-mgr">
      <div className="cp-panel-head">
        <div>
          <h2 id="cp-set-mgr">Managers</h2>
          <p className="cp-panel-sub">
            They run every account {businessName} has, with every taxi company: people, teams, invite links and statements.
          </p>
        </div>
        <button type="button" className="cp-btn" onClick={() => { setError(null); setAdding(true); }}>Add a manager</button>
      </div>
      {list === null ? (
        <div className="cp-muted">Loading…</div>
      ) : (
        <ul className="cp-mgr-list">
          {list.map((m) => (
            <li key={m.id} className="cp-mgr-row">
              <span className="cp-mgr-text">
                <b>{m.name ?? m.email}</b>{" "}
                <span className="cp-muted">
                  {m.name ? `· ${m.email} ` : ""}· {m.is_me ? "you" : status(m)}
                </span>
              </span>
              {!m.is_me && (
                <button
                  className={`cp-kebab ${menu?.id === m.id ? "on" : ""}`}
                  aria-label={`Actions for ${m.name ?? m.email}`}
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
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <div className="cp-error-inline" role="alert">{error}</div>}
      <div className="cp-hint">They sign in at corporate.vellon.ca with a code sent to their email.</div>

      {menu && menuFor && (
        <ManagerMenu
          key={menu.id}
          anchor={menu.anchor}
          label={menuFor.name ?? menuFor.email}
          invited={!menuFor.last_sign_in_at}
          onClose={() => setMenu(null)}
          onRemove={() => setRemoving(menuFor)}
        />
      )}
      {adding && (
        <AddManager
          supabase={supabase}
          businessId={businessId}
          businessName={businessName}
          onClose={() => setAdding(false)}
          onAdded={() => { setAdding(false); load(); }}
        />
      )}
      {removing && (
        <RemoveManager
          manager={removing}
          businessName={businessName}
          onKeep={() => setRemoving(null)}
          onRemove={() => remove(removing)}
        />
      )}
    </section>
  );
}

function ManagerMenu({
  anchor,
  label,
  invited,
  onClose,
  onRemove,
}: {
  anchor: HTMLButtonElement;
  label: string;
  invited: boolean;
  onClose: () => void;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const w = ref.current?.offsetWidth ?? 240;
      const h = ref.current?.offsetHeight ?? 60;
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
  }, [anchor]);

  const placed = pos !== null;
  useEffect(() => {
    if (placed) ref.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
  }, [placed]);

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [anchor, onClose]);

  const close = () => { onClose(); anchor.focus(); };

  return (
    <div
      ref={ref}
      className="cp-menu cp-person-menu"
      role="menu"
      aria-label={`Actions for ${label}`}
      style={pos ? { top: pos.top, left: pos.left } : { visibility: "hidden" }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); close(); } }}
    >
      <button role="menuitem" className="cp-menu-danger" onClick={() => { close(); onRemove(); }}>
        {invited ? "Cancel invite" : "Remove as manager"}
      </button>
    </div>
  );
}

function AddManager({
  supabase,
  businessId,
  businessName,
  onClose,
  onAdded,
}: {
  supabase: SupabaseClient;
  businessId: string;
  businessName: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error: e2 } = await supabase.rpc("ba_add_business_manager", { p_business: businessId, p_email: email });
    setBusy(false);
    if (e2 || !data?.ok) {
      setError(REASONS[data?.reason] ?? "We couldn't add them. Try again.");
      return;
    }
    onAdded();
  }

  return (
    <div className="cp-scrim" role="dialog" aria-modal="true" aria-labelledby="cp-add-mgr-title" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="cp-dialog" onSubmit={add}>
        <h2 id="cp-add-mgr-title">Add a manager</h2>
        <p>They&apos;ll run every account {businessName} has, and get an email to sign in.</p>
        <label className="cp-label" htmlFor="cp-add-mgr-email">Their work email</label>
        <input id="cp-add-mgr-email" className="cp-input" type="email" autoFocus required autoComplete="off"
          value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} />
        {error && <div className="cp-error-inline" role="alert" style={{ marginTop: 8 }}>{error}</div>}
        <div className="cp-actions">
          <button type="button" className="cp-btn" onClick={onClose}>Cancel</button>
          <button className="cp-btn cp-btn-primary" disabled={busy || !email.trim()}>{busy ? "Adding…" : "Add manager"}</button>
        </div>
      </form>
    </div>
  );
}

function RemoveManager({
  manager,
  businessName,
  onKeep,
  onRemove,
}: {
  manager: BizManager;
  businessName: string;
  onKeep: () => void;
  onRemove: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const who = manager.name ?? manager.email;
  const invited = !manager.last_sign_in_at;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onKeep();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onKeep]);

  return (
    <div className="cp-scrim" role="dialog" aria-modal="true" aria-labelledby="cp-rm-mgr-title" onClick={(e) => e.target === e.currentTarget && onKeep()}>
      <div className="cp-dialog">
        <h2 id="cp-rm-mgr-title">{invited ? `Cancel the invite to ${who}?` : `Remove ${who}?`}</h2>
        <p>
          {invited
            ? `They won't be able to sign in to ${businessName}'s portal. You can add them again later.`
            : `They lose access to every account ${businessName} has. You can add them again later.`}
        </p>
        <div className="cp-actions">
          <button className="cp-btn" autoFocus onClick={onKeep}>Keep</button>
          <button className="cp-btn cp-btn-destructive" disabled={busy}
            onClick={async () => { setBusy(true); await onRemove(); setBusy(false); }}>
            {invited ? "Cancel invite" : "Remove"}
          </button>
        </div>
      </div>
    </div>
  );
}
