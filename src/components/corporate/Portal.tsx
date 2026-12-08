"use client";

import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  corporateClient,
  type Application,
  type Business,
  type CompanyPage,
  type ManagedAccount,
} from "@/lib/corporate";
import { useSummaries, accountHealth, billingLabel, moneyWhole, type Summary } from "@/lib/portalSummary";
import SignIn from "./SignIn";
import People from "./People";
import JoinLink from "./JoinLink";
import Rides from "./Rides";
import Statements from "./Statements";
import Statement from "./Statement";
import Welcome from "./Welcome";
import Info from "./Info";
import CompanyLanding from "./CompanyLanding";
import ApplyFlow from "./ApplyFlow";
import PlaceAccount from "./PlaceAccount";
import Waiting from "./Waiting";
import Settings from "./Settings";
import Card from "./Card";
import Sidebar from "./Sidebar";
import Home from "./Home";
import Profile, { type EmailChanged } from "./Profile";

export type AccountTab = "rides" | "people" | "statements" | "invite" | "billing";

/* What the main area shows (portal redesign, approved 2026-12-01): Home first,
   then one taxi company's account with its tabs, the business's settings, the
   manager's own profile, or the applications still waiting. */
export type View =
  | { kind: "home" }
  | { kind: "account"; id: string; tab: AccountTab; rider?: string }
  | { kind: "settings" }
  | { kind: "profile" }
  | { kind: "apps" }
  // A closed account's statements (read-only; mgcj-app 20261205070000).
  | { kind: "closed"; id: string };

type Unplaced = { account_id: string; account_name: string; company_name: string };

// Everything the signed-in portal needs, tagged with the user it was loaded
// for, so a different sign-in never shows the previous person's data while its
// own load is in flight.
type Loaded = {
  userId: string;
  accounts: ManagedAccount[];
  name: string | null;
  unplaced: Unplaced[];
  businesses: Business[];
  applications: Application[];
};

/* initialStatement: opened from the statement email's link
   (corporate.vellon.ca/statements/<id>), shown once the manager is signed in.
   applySlug: corporate.vellon.ca/<slug>, a taxi company's application link
   (mgcj-app .claude/notes/business-portal-design.md). */
export default function Portal({
  initialStatement = null,
  applySlug = null,
}: {
  initialStatement?: string | null;
  applySlug?: string | null;
}) {
  const supabase = corporateClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [version, setVersion] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Where the portal is lives in the URL's query (readUrl / urlFor), so a
  // reload reopens the same page and Back/Forward move between pages. The
  // decline email's /?account=<id>&tab=card and the statement email's
  // /statements/<id> are such URLs too.
  const [initial] = useState(() => readUrl(initialStatement));
  // An entry link's account id may be "" (statement link: the account is
  // learnt from the statement) or one this person does not manage; both fall
  // back to the business's first account below.
  const [view, setView] = useState<View>(initial.view);
  const [businessId, setBusinessId] = useState<string | null>(initial.business);
  const [statementId, setStatementId] = useState<string | null>(initial.statement);
  const [showSignIn, setShowSignIn] = useState(!!initialStatement || initial.linked);
  // undefined: still reading; null: no such company (a plain "not found").
  const [company, setCompany] = useState<CompanyPage | null | undefined>(applySlug ? undefined : null);
  const [applying, setApplying] = useState(!!applySlug);
  // A sign-in email change that just went through: Profile shows it after the
  // session switch reloads everything.
  const [emailChanged, setEmailChanged] = useState<EmailChanged | null>(null);

  // Back / Forward: the URL says where to be.
  const fromHistory = useRef(false);
  useEffect(() => {
    const onPop = () => {
      const u = readUrl(null);
      fromHistory.current = true;
      setView(u.view);
      setBusinessId(u.business);
      setStatementId(u.statement);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    // Only state here: calling supabase from inside this callback deadlocks
    // the client (onauthstatechange-callback-deadlock).
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !applySlug) return;
    supabase.rpc("ba_company_application_page", { p_slug: applySlug }).then(({ data }) => {
      setCompany((data as CompanyPage | null) ?? null);
    });
  }, [supabase, applySlug]);

  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!supabase || !userId) return;
    let alive = true;
    Promise.all([
      supabase.rpc("ba_my_managed_accounts"),
      supabase.rpc("ba_my_manager_name"),
      supabase.rpc("ba_unplaced_accounts"),
      supabase.rpc("ba_my_businesses"),
      supabase.rpc("ba_my_applications"),
    ]).then(([acc, nm, un, biz, apps]) => {
      if (!alive) return;
      if (acc.error || un.error || biz.error || apps.error) {
        setLoadError("We couldn't load your accounts. Refresh to try again.");
        return;
      }
      setLoadError(null);
      setLoaded({
        userId,
        accounts: (acc.data ?? []) as ManagedAccount[],
        // Unreadable: carry on without asking, rather than block the portal.
        name: nm.error ? "" : ((nm.data as string | null) ?? null),
        unplaced: (un.data ?? []) as Unplaced[],
        businesses: (biz.data ?? []) as Business[],
        applications: (apps.data ?? []) as Application[],
      });
    });
    return () => {
      alive = false;
    };
  }, [supabase, userId, version]);
  const data = loaded && loaded.userId === userId ? loaded : null;
  const reload = () => setVersion((v) => v + 1);

  // The business shown: the one picked, else the one an entry link's account
  // sits under, else the first with an account, else the first.
  const businesses = data ? orderedBusinesses(data) : [];
  const linkedAccount = data && view.kind === "account"
    ? data.accounts.find((a) => a.account_id === view.id && a.account_status !== "closed")
    : undefined;
  const business =
    businesses.find((b) => b.id === businessId)
    ?? businesses.find((b) => b.id === linkedAccount?.business_id)
    ?? businesses.find((b) => data?.accounts.some((a) => a.business_id === b.id))
    ?? businesses[0]
    ?? null;
  const ofBusiness = data && business ? data.accounts.filter((a) => a.business_id === business.id) : [];
  // A closed account has nothing to manage: only its statements, from Home.
  const accounts = ofBusiness.filter((a) => a.account_status !== "closed");
  const closedAccounts = ofBusiness.filter((a) => a.account_status === "closed");
  const applications = data && business
    ? data.applications.filter((a) => a.business_id === business.id && (a.status === "pending" || a.status === "declined"))
    : [];
  const { summaries, refresh: refreshSummaries } = useSummaries(supabase, accounts.map((a) => a.account_id), version);

  // The page as it will be shown once loaded (the same fallbacks as `shown`
  // below), written to the URL: a new entry for a move, a replacement for a
  // fallback, the first write or Back/Forward. Not while applying (that flow
  // owns its own path) or before the accounts are known.
  const urlView: View | null = !data ? null
    : view.kind === "account"
      ? (() => {
          const a = accounts.find((x) => x.account_id === view.id) ?? accounts[0];
          return a ? { ...view, id: a.account_id } : { kind: "home" as const };
        })()
    : view.kind === "closed" && !closedAccounts.some((a) => a.account_id === view.id) ? { kind: "home" }
    : view.kind === "apps" && applications.length === 0 ? { kind: "home" }
    : view;
  const wantedUrl = session && urlView && !(applySlug && applying)
    ? urlFor(urlView, businesses.length > 1 ? business?.id ?? null : null, statementId)
    : null;
  const wroteOnce = useRef(false);
  useEffect(() => {
    if (!wantedUrl) return;
    const now = window.location.pathname + window.location.search;
    const replace = !wroteOnce.current || fromHistory.current;
    wroteOnce.current = true;
    fromHistory.current = false;
    if (wantedUrl === now) return;
    if (replace) window.history.replaceState(null, "", wantedUrl);
    else window.history.pushState(null, "", wantedUrl);
  }, [wantedUrl]);

  // Leave the company link for the portal itself once applying is over: drop
  // the slug from the path rather than going to "/", which on a Preview (where
  // the portal lives at /corporate) is the product site.
  function endApplying() {
    setApplying(false);
    if (applySlug) {
      const path = window.location.pathname.replace(/\/[^/]+\/?$/, "");
      window.history.replaceState(null, "", path || "/");
    }
    setView({ kind: "home" });
    reload();
  }

  if (!supabase) {
    return (
      <div className="cp-auth">
        <div className="cp-auth-card">
          <div className="cp-auth-brand">Vellon Corporate</div>
          <h1>Not available yet</h1>
          <p>The business account portal isn&apos;t open yet.</p>
        </div>
      </div>
    );
  }
  if (session === undefined || company === undefined) return null;

  if (!session) {
    if (applySlug && applying && !showSignIn) {
      if (!company) return <NotFound />;
      return <CompanyLanding supabase={supabase} company={company} onSignIn={() => setShowSignIn(true)} />;
    }
    if (!showSignIn) return <Info onSignIn={() => setShowSignIn(true)} />;
    return <SignIn supabase={supabase} />;
  }

  // signOut defaults to GLOBAL scope, which would end the person's other
  // sessions too (signout-scope bug); this device only.
  const signOut = () => supabase.auth.signOut({ scope: "local" });
  const email = session.user.email ?? "";

  if (loadError || !data) {
    return (
      <div className="cp-auth">
        <div className="cp-auth-card">
          <div className="cp-auth-brand">Vellon Corporate</div>
          <p>{loadError ?? "Loading…"}</p>
          <button className="cp-btn" onClick={signOut}>Sign out</button>
        </div>
      </div>
    );
  }

  if (data.name === null) {
    return <Welcome supabase={supabase} current={null} onSaved={(name) => setLoaded({ ...data, name })} />;
  }

  if (applySlug && applying && company) {
    return (
      <ApplyFlow
        supabase={supabase}
        company={company}
        businesses={data.businesses}
        onDone={endApplying}
        onCancel={endApplying}
      />
    );
  }
  if (applySlug && applying && !company) return <NotFound />;

  if (data.unplaced.length > 0) {
    return (
      <PlaceAccount
        key={data.unplaced[0].account_id}
        supabase={supabase}
        account={data.unplaced[0]}
        businesses={data.businesses}
        onDone={reload}
      />
    );
  }

  const waitingShown = data.applications.some((a) => a.status === "pending" || a.status === "declined");
  if (data.accounts.length === 0 && !waitingShown) {
    return (
      <div className="cp-auth">
        <div className="cp-auth-card">
          <div className="cp-auth-brand">Vellon Corporate</div>
          <h1>No account to manage</h1>
          <p>{email}{" "}isn&apos;t a manager of any business account right now. If you think it should be, ask the taxi company.</p>
          <button className="cp-btn" onClick={signOut}>Sign out</button>
        </div>
      </div>
    );
  }

  // An account view whose account is not under this business falls back to
  // the business's first account; with none, Home.
  const account = view.kind === "account"
    ? accounts.find((a) => a.account_id === view.id) ?? accounts[0] ?? null
    : null;
  // A business with no account yet, only applications, opens on them.
  const closedShown = view.kind === "closed" ? closedAccounts.find((a) => a.account_id === view.id) ?? null : null;
  // The statement email's link with no open account to show it under (a
  // business whose only account was closed): the statement on its own.
  const loneStatement = view.kind === "account" && !account && statementId ? statementId : null;
  const shown: View = view.kind === "account" && !account ? { kind: "home" }
    : view.kind === "closed" && !closedShown ? { kind: "home" }
    : view.kind === "apps" && applications.length === 0 ? { kind: "home" }
    : view.kind === "home" && accounts.length === 0 && applications.length > 0 ? { kind: "apps" }
    : view;

  const go = (v: View) => {
    setView(v);
    setStatementId(null);
  };
  // Open an account from anywhere (a statement names its own), switching
  // business if it sits under another.
  const openAccount = (id: string, tab: AccountTab) => {
    const a = data.accounts.find((x) => x.account_id === id);
    if (!a) return;
    if (a.account_status === "closed") {
      if (a.business_id) setBusinessId(a.business_id);
      setView({ kind: "closed", id });
      return;
    }
    if (a.business_id) setBusinessId(a.business_id);
    setView({ kind: "account", id, tab });
  };

  return (
    <div className="cp-shell">
      <Sidebar
        businesses={businesses}
        business={business}
        onBusiness={(id) => { setBusinessId(id); go({ kind: "home" }); }}
        accounts={accounts}
        applications={applications}
        summaries={summaries}
        view={shown}
        onView={go}
        name={data.name}
        email={email}
        onSignOut={signOut}
      />
      <div className="cp-content">
        {loneStatement ? (
          <Statement
            key={loneStatement}
            supabase={supabase}
            id={loneStatement}
            onBack={() => go({ kind: "home" })}
            onAccount={(id) => openAccount(id, "statements")}
          />
        ) : shown.kind === "home" ? (
          <Home
            business={business}
            accounts={accounts}
            closed={closedAccounts}
            applications={applications}
            summaries={summaries}
            onView={go}
            onStatement={(accountId, id) => { openAccount(accountId, "statements"); setStatementId(id); }}
          />
        ) : shown.kind === "closed" && closedShown ? (
          statementId ? (
            <Statement
              key={statementId}
              supabase={supabase}
              id={statementId}
              onBack={() => setStatementId(null)}
              onAccount={(id) => openAccount(id, "statements")}
            />
          ) : (
            <Statements key={closedShown.account_id} supabase={supabase} account={closedShown} onOpen={setStatementId} />
          )
        ) : shown.kind === "apps" ? (
          <Waiting supabase={supabase} applications={applications} onChanged={reload} />
        ) : shown.kind === "settings" ? (
          business ? (
            <Settings key={business.id} supabase={supabase} business={business} onBusinessSaved={reload} />
          ) : null
        ) : shown.kind === "profile" ? (
          <Profile
            supabase={supabase}
            name={data.name}
            email={email}
            changed={emailChanged}
            onSaved={(name) => setLoaded({ ...data, name })}
            onEmailChanged={setEmailChanged}
            onSignOut={signOut}
          />
        ) : account && shown.kind === "account" ? (
          <AccountView
            key={account.account_id}
            account={account}
            summary={summaries[account.account_id]}
            tab={shown.tab}
            onTab={(tab) => go({ kind: "account", id: account.account_id, tab })}
          >
            {(tab) => {
              const card = summaries[account.account_id]?.card;
              return tab === "people" ? (
                <People
                  supabase={supabase}
                  account={account}
                  onViewRides={(rider) => go({ kind: "account", id: account.account_id, tab: "rides", rider })}
                />
              ) : tab === "invite" ? (
                <JoinLink
                  supabase={supabase}
                  account={account}
                  email={email}
                  onDomain={(d) =>
                    setLoaded({ ...data, accounts: data.accounts.map((x) => (x.account_id === account.account_id ? { ...x, join_domain: d } : x)) })
                  }
                />
              ) : tab === "billing" ? (
                card ? (
                  <Card
                    supabase={supabase}
                    account={account}
                    view={card}
                    onChanged={() => refreshSummaries(account.account_id)}
                  />
                ) : (
                  <main className="cp-main cp-narrow"><div className="cp-empty">Loading…</div></main>
                )
              ) : tab === "rides" ? (
                <Rides
                  key={shown.rider ?? ""}
                  supabase={supabase}
                  account={account}
                  statements={summaries[account.account_id]?.statements ?? []}
                  onStatement={(id) => { go({ kind: "account", id: account.account_id, tab: "statements" }); setStatementId(id); }}
                  initialRider={shown.rider}
                />
              ) : statementId ? (
                <Statement
                  key={statementId}
                  supabase={supabase}
                  id={statementId}
                  onBack={() => setStatementId(null)}
                  onAccount={(id) => openAccount(id, "statements")}
                />
              ) : (
                <Statements supabase={supabase} account={account} onOpen={setStatementId} />
              );
            }}
          </AccountView>
        ) : null}
      </div>
    </div>
  );
}

/* One taxi company's account: its name, how it bills and its limit, then the
   tabs. Billing is the card page, so it only shows on an account billed to a
   card. */
function AccountView({
  account,
  summary,
  tab,
  onTab,
  children,
}: {
  account: ManagedAccount;
  summary: Summary | undefined;
  tab: AccountTab;
  onTab: (t: AccountTab) => void;
  children: (tab: AccountTab) => React.ReactNode;
}) {
  const mode = summary?.card?.billing_mode ?? summary?.usage?.billing_mode ?? null;
  const cardMode = mode === "card" || mode === "card_monthly";
  // Billing waits for the card view before it falls back; until then it shows Loading.
  const shownTab: AccountTab = tab === "billing" && summary?.card && !cardMode ? "rides" : tab;
  const health = summary ? accountHealth(account, summary) : null;
  const limit = summary?.usage?.monthly_limit_cents;
  const tabs: { id: AccountTab; label: string }[] = [
    { id: "rides", label: "Rides" },
    { id: "people", label: "People" },
    { id: "statements", label: "Statements" },
    { id: "invite", label: "Invite links" },
    ...(cardMode || shownTab === "billing" ? [{ id: "billing" as const, label: "Billing" }] : []),
  ];
  const requested = summary?.requested ?? 0;
  return (
    <>
      <header className="cp-acct-head">
        <h1>{account.company_name}</h1>
        <div className="cp-acct-sub">
          {[
            billingLabel(mode),
            limit != null ? `${moneyWhole(limit)} a month limit` : summary?.usage ? "No monthly limit" : null,
            account.account_status === "suspended" ? "Suspended by the taxi company" : null,
          ].filter(Boolean).join(" · ")}
        </div>
        <nav className="cp-tabs" aria-label={account.company_name}>
          {tabs.map((t) => (
            <button
              key={t.id}
              className={shownTab === t.id ? "on" : ""}
              aria-current={shownTab === t.id ? "page" : undefined}
              onClick={() => onTab(t.id)}
            >
              {t.id === "billing" && health?.cardIssue && (
                <span className="cp-nav-dot" style={{ background: health.dot }} aria-hidden="true" />
              )}
              {t.label}
              {t.id === "people" && requested > 0 && <span className="cp-count" aria-hidden="true">{requested}</span>}
              {t.id === "people" && requested > 0 && <span className="cp-sr"> ({requested} asking to join)</span>}
              {t.id === "billing" && health?.cardIssue && <span className="cp-sr"> ({health.note})</span>}
            </button>
          ))}
        </nav>
      </header>
      {cardMode && health?.cardIssue === "no_card" && shownTab !== "billing" && (
        <div className="cp-card-missing-wrap">
          <div className="cp-banner cp-card-missing" style={{ marginBottom: 0 }}>
            <span className="cp-dot" style={{ background: "var(--amber)" }} />
            <span className="cp-card-missing-text">
              <b>Add a card so your people can book</b>
              <span className="cp-hint">
                {account.company_name}{" "}bills this account to a card, {mode === "card_monthly" ? "one charge per monthly statement" : "one charge per ride"}. Until a manager adds one, rides
                can&apos;t be booked on the account.
              </span>
            </span>
            <button className="cp-btn cp-btn-primary" onClick={() => onTab("billing")}>Add a card</button>
          </div>
        </div>
      )}
      {children(shownTab)}
    </>
  );
}

// Businesses this person manages, plus any they only have an application
// under; by name.
function orderedBusinesses(d: Loaded): Business[] {
  const list = [...d.businesses];
  for (const a of d.applications) {
    if (!list.some((b) => b.id === a.business_id)) {
      list.push({ id: a.business_id, name: a.business_name, billing_address: null, contact_phone: null, account_count: 0 });
    }
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

const UUID = /^[0-9a-f-]{36}$/i;
const TABS: AccountTab[] = ["rides", "people", "statements", "invite", "billing"];

/* The page a URL names:
     ?account=<id>&tab=<tab>[&rider=<name>] an account (tab=card: the decline
                                            email's old name for billing)
     ?closed=<id>                           a closed account's statements
     ?view=settings|profile|apps            the other pages
     &business=<id>                         which business, when there are several
     &statement=<id>                        a statement open
   and the statement email's /statements/<id>. An account this person does not
   manage falls back to their first (see `shown`). `linked`: an email link,
   which opens on sign-in rather than the portal's info page. */
function readUrl(initialStatement: string | null): {
  view: View; business: string | null; statement: string | null; linked: boolean;
} {
  const home = { view: { kind: "home" } as View, business: null, statement: initialStatement, linked: false };
  if (typeof window === "undefined") return home;
  const q = new URLSearchParams(window.location.search);
  const id = (k: string) => { const v = q.get(k); return v && UUID.test(v) ? v : null; };
  const business = id("business");
  const statement = initialStatement ?? id("statement");
  const account = q.get("account");
  const tabParam = q.get("tab");
  const tab: AccountTab = tabParam === "card" ? "billing"
    : TABS.includes(tabParam as AccountTab) ? (tabParam as AccountTab) : statement ? "statements" : "rides";
  const closed = id("closed");
  const page = q.get("view");
  let view: View;
  if (account != null || tabParam === "card") {
    // The People page's "View rides": the member's name, put in the search box.
    const rider = (q.get("rider") ?? "").trim().slice(0, 120) || null;
    view = { kind: "account", id: account && UUID.test(account) ? account : "", tab, ...(rider ? { rider } : {}) };
  } else if (closed) {
    view = { kind: "closed", id: closed };
  } else if (page === "settings" || page === "profile" || page === "apps") {
    view = { kind: page };
  } else if (statement) {
    view = { kind: "account", id: "", tab: "statements" };
  } else {
    view = { kind: "home" };
  }
  return { view, business, statement, linked: account != null || tabParam === "card" };
}

/* The URL for a page: the portal's own path (on a Preview it is /corporate;
   the statement email's /statements/<id> folds into ?statement=) and the
   query readUrl reads. */
function urlFor(v: View, business: string | null, statement: string | null): string {
  const q = new URLSearchParams();
  if (v.kind === "account") {
    q.set("account", v.id);
    q.set("tab", v.tab);
    if (v.rider) q.set("rider", v.rider);
  } else if (v.kind === "closed") {
    q.set("closed", v.id);
  } else if (v.kind !== "home") {
    q.set("view", v.kind);
  }
  if (business) q.set("business", business);
  if (statement) q.set("statement", statement);
  const path = window.location.pathname.replace(/\/statements\/[^/]+\/?$/, "") || "/";
  const qs = q.toString();
  return qs ? `${path}?${qs}` : path;
}

function NotFound() {
  return (
    <div className="cp-auth">
      <div className="cp-auth-card">
        <div className="cp-auth-brand">Vellon Corporate</div>
        <h1>Page not found</h1>
        <p>Check the link the taxi company gave you.</p>
      </div>
    </div>
  );
}
