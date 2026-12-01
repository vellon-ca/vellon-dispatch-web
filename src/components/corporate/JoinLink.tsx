"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import { joinLink, type JoinCode, type ManagedAccount } from "@/lib/corporate";

/* Invite links (portal redesign step 3, approved 2026-12-01): one invite link
   with its QR code (PNG, SVG, a printable poster), then the work email domain.
   New link replaces the current one. Every link needs a manager's approval for
   each person who uses it, which is what keeps a shared poster safe. */

type Qr = { size: number; dark: (r: number, c: number) => boolean };

function makeQr(text: string): Qr {
  const m = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
  return { size: m.size, dark: (r, c) => !!m.get(r, c) };
}

const QUIET = 2; // modules of white border

function qrPath(qr: Qr): string {
  let d = "";
  for (let r = 0; r < qr.size; r++)
    for (let c = 0; c < qr.size; c++) if (qr.dark(r, c)) d += `M${c + QUIET} ${r + QUIET}h1v1h-1z`;
  return d;
}

function QrSvg({ qr, size, label }: { qr: Qr; size: number; label: string }) {
  const n = qr.size + QUIET * 2;
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" className="cp-qr">
      <rect width={n} height={n} fill="#fff" />
      <path d={qrPath(qr)} fill="#000" />
    </svg>
  );
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadSvg(qr: Qr, name: string) {
  const n = qr.size + QUIET * 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${qrPath(qr)}" fill="#000"/></svg>`;
  save(new Blob([svg], { type: "image/svg+xml" }), name);
}

function downloadPng(qr: Qr, name: string) {
  const n = qr.size + QUIET * 2;
  const scale = Math.ceil(1024 / n);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  for (let r = 0; r < qr.size; r++)
    for (let c = 0; c < qr.size; c++) if (qr.dark(r, c)) ctx.fillRect((c + QUIET) * scale, (r + QUIET) * scale, scale, scale);
  canvas.toBlob((b) => b && save(b, name), "image/png");
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function JoinLink({
  supabase,
  account,
  email,
  onDomain,
}: {
  supabase: SupabaseClient;
  account: ManagedAccount;
  /** The manager's own sign-in email: its domain is the only one they may turn on. */
  email: string;
  onDomain: (domain: string | null) => void;
}) {
  const [codes, setCodes] = useState<JoinCode[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [poster, setPoster] = useState(false);

  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    supabase
      .from("account_join_codes")
      .select("id, code, requires_approval, uses, max_uses, expires_at, created_at")
      .eq("account_id", account.account_id)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .then(({ data, error: e }) => {
        if (!alive) return;
        if (e) setError("We couldn't load your invite links.");
        else setCodes((data ?? []) as JoinCode[]);
      });
    return () => {
      alive = false;
    };
  }, [supabase, account.account_id, version]);

  const current = codes?.[0] ?? null;
  const others = codes?.slice(1) ?? [];
  const link = current ? joinLink(account.company_slug, current.code) : null;
  const qr = useMemo(() => (link ? makeQr(link) : null), [link]);
  const fileBase = `invite-${account.company_slug}-${current?.code ?? ""}`;

  // New link: make the new one first, then turn the old one off, so a
  // failure never leaves the account with no link.
  async function newLink() {
    if (current && !window.confirm("Make a new link? Your current link and QR code stop working, so posters and emails with it need the new one.")) return;
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase.rpc("ba_create_join_code", { p_account: account.account_id });
    if (e || !data?.ok) {
      setBusy(false);
      setError("We couldn't make a link. Try again.");
      return;
    }
    if (current) {
      const { data: r, error: e2 } = await supabase.rpc("ba_revoke_join_code", { p_code_id: current.id });
      if (e2 || !r?.ok) setError("The new link is ready, but we couldn't turn the old one off. Turn it off below.");
    }
    setBusy(false);
    load();
  }

  async function turnOff(c: JoinCode) {
    if (!window.confirm("Turn this link off? Anyone who has it can no longer ask to join.")) return;
    const { data, error: e } = await supabase.rpc("ba_revoke_join_code", { p_code_id: c.id });
    if (e || !data?.ok) setError("We couldn't turn it off. Try again.");
    else load();
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy didn't work in this browser. Select the link and copy it.");
    }
  }

  // The poster prints on its own: the body class hides everything else.
  useEffect(() => {
    if (!poster) return;
    document.body.classList.add("cp-poster-print");
    const done = () => setPoster(false);
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
      document.body.classList.remove("cp-poster-print");
    };
  }, [poster]);

  const who = account.business_name ?? account.account_name;

  return (
    <main className="cp-main cp-invite">
      {error && <div className="cp-banner" style={{ color: "var(--red)" }} role="alert">{error}</div>}

      <section aria-labelledby="cp-link-h" className="cp-invite-sec">
        <div className="cp-invite-head">
          <div>
            <h2 id="cp-link-h">Invite link and QR code</h2>
            <p>
              Share it in an email or put the QR code on a poster. Anyone who uses it asks to join, and a manager
              approves them first.
            </p>
          </div>
          <button className={`cp-btn ${current ? "" : "cp-btn-primary"}`} disabled={busy || codes === null} onClick={newLink}>
            {busy ? "Making…" : current ? "New link" : "Make a link"}
          </button>
        </div>

        {codes === null ? (
          <div className="cp-card"><div className="cp-empty">Loading…</div></div>
        ) : !current || !qr || !link ? (
          <div className="cp-card"><div className="cp-empty">No link yet. Make one to get a QR code.</div></div>
        ) : (
          <div className="cp-card cp-invite-card">
            <QrSvg qr={qr} size={168} label="QR code for the invite link" />
            <div className="cp-invite-body">
              <div className="cp-invite-linkrow">
                <code className="cp-invite-link">{link.replace(/^https:\/\//, "")}</code>
                <button className="cp-btn cp-btn-primary" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
              </div>
              <div className="cp-invite-actions">
                <button className="cp-btn" onClick={() => downloadPng(qr, fileBase + ".png")}>Download QR (PNG)</button>
                <button className="cp-btn" onClick={() => downloadSvg(qr, fileBase + ".svg")}>Download QR (SVG)</button>
                <button className="cp-btn" onClick={() => setPoster(true)}>Printable poster (PDF)</button>
              </div>
              <div className="cp-invite-meta">
                <span>Made {shortDate(current.created_at)}</span>
                <span><b>{current.uses}</b> {current.uses === 1 ? "person" : "people"} used it</span>
                {!current.requires_approval && <span>Joins without approval</span>}
                <button className="cp-link cp-btn-danger" onClick={() => turnOff(current)}>Turn off…</button>
              </div>
            </div>
          </div>
        )}

        {others.length > 0 && (
          <div className="cp-card">
            <div className="cp-card-head"><span className="cp-card-title">Older links still on · {others.length}</span></div>
            {others.map((c) => (
              <div key={c.id} className="cp-row">
                <span className="cp-mono" style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{joinLink(account.company_slug, c.code).replace(/^https:\/\//, "")}</span>
                <span className="cp-muted">Made {shortDate(c.created_at)} · used {c.uses}</span>
                <button className="cp-link cp-btn-danger" onClick={() => turnOff(c)}>Turn off…</button>
              </div>
            ))}
          </div>
        )}
      </section>

      <WorkDomain supabase={supabase} account={account} email={email} onDomain={onDomain} />

      {poster && qr && link &&
        createPortal(
          <div className="cp-poster" aria-hidden="true">
            <div className="cp-poster-title">Ride with {account.company_name} on {who}&apos;s account</div>
            <div className="cp-poster-sub">Scan to join. A manager approves each person.</div>
            <QrSvg qr={qr} size={420} label="" />
            <div className="cp-poster-link">{link.replace(/^https:\/\//, "")}</div>
            <div className="cp-poster-foot">Get the {account.company_name} app, then use this link or code to ask to join.</div>
          </div>,
          document.body,
        )}
    </main>
  );
}

function WorkDomain({
  supabase,
  account,
  email,
  onDomain,
}: {
  supabase: SupabaseClient;
  account: ManagedAccount;
  email: string;
  onDomain: (domain: string | null) => void;
}) {
  const own = email.split("@")[1]?.toLowerCase() ?? "";
  const [free, setFree] = useState<boolean | null>(null);
  const [value, setValue] = useState(own);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const on = account.join_domain;

  useEffect(() => {
    let alive = true;
    if (!own) return;
    supabase.rpc("ba_is_free_email_domain", { p_domain: own }).then(({ data }) => {
      if (alive) setFree(data === true);
    });
    return () => {
      alive = false;
    };
  }, [supabase, own]);

  async function set(domain: string) {
    setBusy(true);
    setError(null);
    setNote(null);
    const { data, error: e } = await supabase.rpc("ba_set_join_domain", { p_account: account.account_id, p_domain: domain });
    setBusy(false);
    if (e || !data?.ok) {
      setError(
        data?.reason === "not_own_domain"
          ? `It has to be your own email's domain: ${own}.`
          : data?.reason === "free_email_domain"
            ? "Free email providers can't be used."
            : data?.reason === "bad_request"
              ? "That doesn't look like a domain, e.g. example.com."
              : "We couldn't save that. Try again.",
      );
      return;
    }
    onDomain(data.join_domain ?? null);
    if (domain && data.invited > 0)
      setNote(`${data.invited === 1 ? "1 person" : `${data.invited} people`} at @${data.join_domain} who already use the ${account.company_name} app ${data.invited === 1 ? "was" : "were"} invited.`);
  }

  return (
    <section aria-labelledby="cp-dom-h" className="cp-invite-sec">
      <div>
        <h2 id="cp-dom-h">Work email domain</h2>
        <p>
          People who sign in to the {account.company_name} app with a verified email at this domain get an invitation
          automatically. They still accept it in the app, and you can remove anyone later.
        </p>
      </div>
      <div className="cp-card cp-domain-card">
        {on ? (
          <div className="cp-domain-on">
            <span className="cp-status"><span className="cp-dot" style={{ background: "var(--green)" }} />On for <b>@{on}</b></span>
            <button className="cp-btn" disabled={busy} onClick={() => set("")}>{busy ? "Turning off…" : "Turn off"}</button>
          </div>
        ) : !own || free ? (
          <p className="cp-hint" style={{ margin: 0 }}>
            You sign in with {own ? <b>{own}</b> : "an email"}, which isn&apos;t a work domain, so there&apos;s nothing to turn
            on. A manager who signs in with a work email can turn this on.
          </p>
        ) : (
          <form className="cp-domain-form" onSubmit={(e) => { e.preventDefault(); set(value); }}>
            <label className="cp-label" htmlFor="cp-domain">Domain</label>
            <div className="cp-domain-row">
              <span className="cp-domain-input">
                <span aria-hidden="true">@</span>
                <input id="cp-domain" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" spellCheck={false} />
              </span>
              <button className="cp-btn cp-btn-primary" disabled={busy || !value.trim()}>{busy ? "Turning on…" : "Turn on"}</button>
            </div>
          </form>
        )}
        {error && <div className="cp-error" role="alert">{error}</div>}
        {note && <div className="cp-hint" role="status" style={{ marginTop: 10 }}>{note}</div>}
        <ul className="cp-domain-rules">
          <li>It must be your own email&apos;s domain{own ? <>: you sign in as {email.split("@")[0]}@<b>{own}</b></> : ""}.</li>
          <li>Free email providers (gmail.com, outlook.com, hotmail.com and similar) can&apos;t be used.</li>
          <li>Only verified sign-in emails count, never an email someone typed for receipts.</li>
        </ul>
      </div>
    </section>
  );
}
