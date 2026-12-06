"use client";

import { useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/* The manager's own profile (mockup "Your profile", approved 2026-12-01).
   The name is theirs across every account they manage (ba_set_my_manager_name
   keys it by sign-in email).

   Changing the sign-in email (mgcj-app business-portal-design.md, "Manager
   sign-in email change"): the manager's seats move to the new address; the
   address's login is never edited, because it is shared with the passenger
   app. The code is verified on a SECOND client that keeps nothing, so this
   session stays until the move is done; manager-change-email then revokes it
   and this page adopts the new one. */

export type EmailChanged = {
  email: string;
  join_domains_kept: { account_name: string; company_name: string; join_domain: string }[];
};

const CHANGE_REASONS: Record<string, string> = {
  bad_email: "Enter a full email address.",
  same_email: "That's the email you sign in with now.",
  email_unavailable: "That email can't be used. Try another.",
  too_many: "Too many tries. Wait an hour and try again.",
  stale_verification: "That code has expired. Send a new one.",
  not_a_manager: "You don't manage any business account right now.",
};
function changeError(reason: string | undefined, names?: string[]): string {
  if (reason === "already_manages") {
    return `That email already manages ${names?.length ? names.join(", ") : "one of your businesses"}. Ask a co-manager to remove it first, or use another email.`;
  }
  return CHANGE_REASONS[reason ?? ""] ?? "Something went wrong. Try again.";
}

export default function Profile({
  supabase,
  name,
  email,
  changed,
  onSaved,
  onEmailChanged,
  onSignOut,
}: {
  supabase: SupabaseClient;
  name: string;
  email: string;
  /** Set once a change went through; kept by Portal across the reload. */
  changed: EmailChanged | null;
  onSaved: (name: string) => void;
  onEmailChanged: (c: EmailChanged) => void;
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

  // ── sign-in email ────────────────────────────────────────────────
  const [newEmail, setNewEmail] = useState("");
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [proof, setProof] = useState<SupabaseClient | null>(null);
  const [mailBusy, setMailBusy] = useState(false);
  const [mailError, setMailError] = useState<string | null>(null);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    const address = (codeFor ?? newEmail).trim().toLowerCase();
    setMailBusy(true);
    setMailError(null);
    try {
      const { data, error } = await supabase.functions.invoke("manager-change-email", {
        body: { action: "prepare", email: address },
      });
      if (error) throw new Error("We couldn't reach the server. Try again in a moment.");
      if (!data?.ok) throw new Error(changeError(data?.reason, data?.names));
      // A throwaway client: verifying the code must not replace this session.
      const second = proof ?? createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false, storageKey: "vellon-corporate-email-change" } },
      );
      const { error: otpError } = await second.auth.signInWithOtp({ email: address, options: { shouldCreateUser: false } });
      if (otpError) {
        throw new Error(/rate|limit|seconds/i.test(otpError.message)
          ? "Too many codes asked for. Wait a minute and try again."
          : "We couldn't send the code. Try again in a moment.");
      }
      setProof(second);
      setCodeFor(address);
      setCode("");
    } catch (err) {
      setMailError((err as Error).message);
    } finally {
      setMailBusy(false);
    }
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!proof || !codeFor) return;
    setMailBusy(true);
    setMailError(null);
    try {
      const { data: v, error: vError } = await proof.auth.verifyOtp({ email: codeFor, token: code.trim(), type: "email" });
      if (vError || !v.session) throw new Error("That code didn't work. Check it, or send a new one.");
      const { data, error } = await supabase.functions.invoke("manager-change-email", {
        body: { action: "commit", identity_token: v.session.access_token },
      });
      if (error) throw new Error("We couldn't reach the server. Try again in a moment.");
      if (!data?.ok) throw new Error(changeError(data?.reason, data?.names));
      // Told first: the session switch below reloads the portal.
      onEmailChanged({ email: data.email, join_domains_kept: data.join_domains_kept ?? [] });
      await supabase.auth.setSession({ access_token: v.session.access_token, refresh_token: v.session.refresh_token });
    } catch (err) {
      setMailError((err as Error).message);
      setMailBusy(false);
    }
  }

  function cancel() {
    setCodeFor(null);
    setCode("");
    setProof(null);
    setMailError(null);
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

        {changed && changed.email === email && (
          <div className="cp-pf-done" role="status">
            Your sign-in email is now <b>{changed.email}</b>. We let your old address know.
            {changed.join_domains_kept.map((d) => (
              <div key={d.account_name + d.company_name} className="cp-hint" style={{ marginTop: 6 }}>
                {d.account_name} at {d.company_name} still lets people with an @{d.join_domain} email join.
                You can change that under Invite links.
              </div>
            ))}
          </div>
        )}

        {codeFor === null ? (
          <form onSubmit={sendCode} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label className="cp-label" htmlFor="cp-pf-newemail">New email</label>
              <input
                id="cp-pf-newemail"
                className="cp-input"
                style={{ maxWidth: 420 }}
                type="email"
                autoComplete="email"
                required
                value={newEmail}
                onChange={(e) => { setNewEmail(e.target.value); setMailError(null); }}
              />
              <div className="cp-hint" style={{ marginTop: 6 }}>
                This changes how you sign in here only, not how you sign in to a taxi company&apos;s app.
              </div>
            </div>
            <div className="cp-row-actions">
              <button className="cp-btn" disabled={mailBusy || !newEmail.trim()}>
                {mailBusy ? "Sending…" : "Send a code"}
              </button>
              {mailError && <span className="cp-error-inline" role="alert">{mailError}</span>}
            </div>
          </form>
        ) : (
          <form className="cp-pf-code" onSubmit={confirm}>
            <div style={{ fontWeight: 600 }}>Check {codeFor}</div>
            <div className="cp-muted">
              Enter the 6-digit code we sent. Your email changes only once the code is entered.
              Until then you keep signing in with the old one.
            </div>
            <div className="cp-pf-code-row">
              <input
                aria-label="Code"
                className="cp-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={code}
                onChange={(e) => { setCode(e.target.value.replace(/\D/g, "")); setMailError(null); }}
              />
              <button className="cp-btn cp-btn-primary" disabled={mailBusy || code.length !== 6}>
                {mailBusy ? "Changing…" : "Change email"}
              </button>
              <button type="button" className="cp-link" onClick={cancel} disabled={mailBusy}>Cancel</button>
            </div>
            {mailError && <div className="cp-error-inline" role="alert">{mailError}</div>}
            <button type="button" className="cp-link" style={{ alignSelf: "flex-start" }} onClick={() => sendCode()} disabled={mailBusy}>
              Send a new code
            </button>
          </form>
        )}
      </section>

      <div>
        <button className="cp-btn" onClick={onSignOut}>Sign out</button>
      </div>
    </main>
  );
}
