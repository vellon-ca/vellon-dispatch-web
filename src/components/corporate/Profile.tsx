"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

/* The manager's own profile (mockup "Your profile", approved 2026-12-01).
   The name is theirs across every account they manage (ba_set_my_manager_name
   keys it by sign-in email). Changing the sign-in email by code comes in a
   later step. */
export default function Profile({
  supabase,
  name,
  email,
  onSaved,
  onSignOut,
}: {
  supabase: SupabaseClient;
  name: string;
  email: string;
  onSaved: (name: string) => void;
  onSignOut: () => void;
}) {
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.rpc("ba_set_my_manager_name", { p_name: value });
    setBusy(false);
    if (error || !data?.ok) {
      setMsg({ ok: false, text: data?.reason === "bad_name" ? "Enter your name (80 characters at most)." : "We couldn't save that. Try again." });
      return;
    }
    const clean = value.trim().replace(/\s+/g, " ");
    setValue(clean);
    onSaved(clean);
    setMsg({ ok: true, text: "Saved." });
  }

  return (
    <main className="cp-main cp-page">
      <h1 className="cp-page-title">Your profile</h1>

      <form className="cp-panel" onSubmit={save} aria-labelledby="cp-pf-name">
        <h2 id="cp-pf-name">Name</h2>
        <div>
          <label className="cp-label" htmlFor="cp-pf-input">Your name</label>
          <input
            id="cp-pf-input"
            className="cp-input"
            style={{ maxWidth: 420 }}
            autoComplete="name"
            maxLength={80}
            required
            value={value}
            onChange={(e) => { setValue(e.target.value); setMsg(null); }}
          />
        </div>
        <div className="cp-hint">Shown to your co-managers and to the taxi companies you work with.</div>
        <div className="cp-row-actions">
          <button className="cp-btn cp-btn-primary" disabled={busy || !value.trim() || value.trim() === name}>
            {busy ? "Saving…" : "Save"}
          </button>
          {msg && <span className={msg.ok ? "cp-muted" : "cp-error-inline"} role="status">{msg.text}</span>}
        </div>
      </form>

      <section className="cp-panel" aria-labelledby="cp-pf-email">
        <h2 id="cp-pf-email">Sign-in email</h2>
        <div>You sign in as <b>{email}</b>. Statements and card notices go here too.</div>
      </section>

      <div>
        <button className="cp-btn" onClick={onSignOut}>Sign out</button>
      </div>
    </main>
  );
}
