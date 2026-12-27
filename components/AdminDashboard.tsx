"use client";

// Owner-only dashboard. The server is the real gate (the API 404s for
// anyone else); this view simply renders what it returns. Desktop-first —
// small screens get a note rather than a squeezed table.

import Icon from "@/components/Icon";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import BackToMenu from "@/components/BackToMenu";

interface AdminUser {
  userId: string;
  displayName: string;
  email?: string;
  createdAt?: number;
  lastSignInAt?: number;
  bookmarks: number;
  pushDevices: number;
  guest: boolean;
  trusted: boolean;
  deactivated: boolean;
  /** Illumination: null for a guest, who has none */
  tier: Tier | null;
  barnabas: boolean;
}

interface BarnabasSummary {
  configured: boolean;
  model: string;
  perDay: number;
  accountsOnly: boolean;
  people: number;
  today: { turns: number; tokensIn: number; tokensOut: number };
  month: { turns: number; tokensIn: number; tokensOut: number };
  turns: Record<string, number>;
}

type Tier = "standard" | "plus" | "unlimited";

interface Takeover {
  as: string;
  by: string;
  at: number;
  asName: string;
  byName: string;
}

interface Deactivation {
  user: string;
  by: string;
  off: boolean;
  at: number;
  userName: string;
  byName: string;
}

interface AskSummary {
  configured: boolean;
  model: string;
  tiers: { standard: number; plus: number };
  perApp: number;
  today: { questions: number; spend: number };
  month: { questions: number; spend: number };
  people: Record<string, { questions: number; spend: number }>;
}

interface Summary {
  viewerId: string;
  viewerIsOwner: boolean;
  takeoverAvailable: boolean;
  takeovers: Takeover[];
  deactivations: Deactivation[];
  totals: Record<string, number>;
  users: AdminUser[];
  ask: AskSummary;
  barnabas: BarnabasSummary;
}

const TOTALS: { key: string; label: string }[] = [
  { key: "users", label: "People" },
  { key: "clerkUsers", label: "Accounts" },
  { key: "guests", label: "Guests" },
  { key: "onPlan", label: "On a plan" },
  { key: "bookmarks", label: "Bookmarks" },
  { key: "pushDevices", label: "Push devices" },
];

/** An estimate in dollars, to the cent once there are cents to show. */
const dollars = (n: number) =>
  n > 0 && n < 0.01 ? "under $0.01" : `$${n.toFixed(2)}`;

const date = (ts?: number) =>
  ts ? new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";

/** "10 a day", "25 a day" or "Unlimited". */
function tierName(tier: Tier, tiers: { standard: number; plus: number }): string {
  return tier === "unlimited" ? "Unlimited" : `${tiers[tier]} a day`;
}

export default function AdminDashboard() {
  const { t } = useI18n();
  const [data, setData] = useState<Summary | null>(null);
  const [denied, setDenied] = useState(false);
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [clearing, setClearing] = useState<string | null>(null);

  useEffect(() => {
    api<Summary>("/api/admin")
      .then(setData)
      .catch(() => setDenied(true));
  }, []);

  /**
   * Give someone Barnabas, or take him back.
   *
   * Every turn with him is paid for from the owner's key, on a much dearer
   * model than Illumination, so he is given one account at a time.
   */
  const toggleBarnabas = async (u: AdminUser) => {
    const next = !u.barnabas;
    setBusyUser(u.userId);
    try {
      await api("/api/admin/barnabas", {
        method: "POST",
        body: { userId: u.userId, on: next },
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((x) =>
                x.userId === u.userId ? { ...x, barnabas: next } : x
              ),
            }
          : prev
      );
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setBusyUser(null);
    }
  };

  /**
   * Erase the guests nobody named.
   *
   * Left from before accounts, when anybody who opened the app was given a
   * guest id and shown as "Believer". Unlike switching off, this deletes, and
   * the warning says so. The server erases a few at a time, so this asks
   * until none are left or a round removes nothing.
   */
  const clearGuests = async (count: number, off = false) => {
    const warning = off
      ? `Erase ${count} switched-off account${count === 1 ? "" : "s"}?\n\n` +
        `Each one's sign-in, plans, bookmarks, notes and wall are deleted ` +
        `for good. This cannot be undone, and they cannot be switched back ` +
        `on afterwards.`
      : `Erase ${count} guest${count === 1 ? "" : "s"} named "Believer"?\n\n` +
        `Each one's plans, bookmarks, notes and wall are deleted for good. ` +
        `This cannot be undone. Signed-in accounts and guests with a name of ` +
        `their own are not touched.`;
    if (!window.confirm(warning)) return;
    let left = count;
    setClearing(`Erasing… ${left} left`);
    try {
      for (;;) {
        const round = await api<{ removed: number; remaining: number }>(
          "/api/admin/guests",
          {
            method: "POST",
            body: { confirm: off ? "erase-switched-off" : "erase-unnamed-guests" },
          }
        );
        left = round.remaining;
        setClearing(`Erasing… ${left} left`);
        if (left <= 0 || round.removed === 0) break;
      }
      setData(await api<Summary>("/api/admin"));
      if (left > 0) window.alert(`${left} could not be erased. Try again.`);
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setClearing(null);
    }
  };

  /**
   * Hand someone the dashboard, or take it back.
   *
   * Only the owner sees these buttons, and only the owner's request is
   * honoured — the server checks again, because a button that is merely
   * hidden is not a permission.
   */
  const toggleTrust = async (u: AdminUser) => {
    const next = !u.trusted;
    const warning = next
      ? `Give ${u.displayName} admin access?\n\n` +
        `They will see everyone who uses Communion and how much each has ` +
        `saved. They cannot grant this to anyone else, and they cannot ` +
        `stand in an account.`
      : `Take admin access away from ${u.displayName}?`;
    if (!window.confirm(warning)) return;
    setBusyUser(u.userId);
    try {
      await api("/api/admin/trust", {
        method: "POST",
        body: { userId: u.userId, trusted: next },
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((x) =>
                x.userId === u.userId ? { ...x, trusted: next } : x
              ),
            }
          : prev
      );
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setBusyUser(null);
    }
  };

  /**
   * Set someone's Illumination tier.
   *
   * Its own control rather than part of trust, because the two give different
   * things: trust shows somebody the dashboard, and this spends the owner's
   * API credit. Wanting a friend to have the one is no reason to give them
   * the other. Only unlimited asks first — it is the one with no ceiling on
   * what it can cost.
   */
  const setTier = async (u: AdminUser, next: Tier) => {
    if (next === u.tier) return;
    if (
      next === "unlimited" &&
      !window.confirm(
        `Give ${u.displayName} unlimited Illumination?\n\n` +
          `Answers come from your Anthropic API credit, with no daily limit ` +
          `for them, and the app's daily ceiling does not stop them either.`
      )
    ) {
      return;
    }
    setBusyUser(u.userId);
    try {
      await api("/api/admin/ask", {
        method: "POST",
        body: { userId: u.userId, tier: next },
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((x) =>
                x.userId === u.userId ? { ...x, tier: next } : x
              ),
            }
          : prev
      );
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setBusyUser(null);
    }
  };

  /**
   * Switch an account off, or back on.
   *
   * Nothing of theirs is deleted, and the warning says so, because the two
   * are easy to confuse at the moment of pressing and only one of them can be
   * undone. What it does is take away their ability to act: from their next
   * request, every route in the app stops answering to them.
   */
  const toggleActive = async (u: AdminUser) => {
    const next = !u.deactivated;
    const warning = next
      ? `Switch off ${u.displayName}?\n\n` +
        `They will not be able to read, write or sign in here until you ` +
        `switch them back on. Nothing of theirs is deleted — their journal, ` +
        `plans and wall all stay exactly where they are, and switching them ` +
        `back on restores them whole.`
      : `Switch ${u.displayName} back on?\n\nThey get their account back as it was.`;
    if (!window.confirm(warning)) return;
    setBusyUser(u.userId);
    try {
      await api("/api/admin/deactivate", {
        method: "POST",
        body: { userId: u.userId, deactivated: next },
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((x) =>
                x.userId === u.userId ? { ...x, deactivated: next } : x
              ),
            }
          : prev
      );
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setBusyUser(null);
    }
  };

  /**
   * Stand in an account.
   *
   * The reload is not a nicety. This device holds a local copy of whoever it
   * was last signed in as — bookmarks, notes, an outbox of unsent changes —
   * and the app's identity check only runs on a fresh load. Going through it
   * is what stops one person's journal being written into another's account.
   */
  const takeOver = async (u: AdminUser) => {
    const warning =
      `Sign in as ${u.displayName}?\n\n` +
      `You will see and do everything as them until you stop, and anything ` +
      `you write will be theirs. Your own bookmarks and notes will be ` +
      `re-fetched from the server when you come back.`;
    if (!window.confirm(warning)) return;
    setBusyUser(u.userId);
    try {
      await api("/api/admin/impersonate", {
        method: "POST",
        body: { userId: u.userId },
      });
      await import("@/lib/offline")
        .then((m) => m.clearApiCache())
        .catch(() => {});
      window.location.href = "/";
    } catch (e) {
      window.alert((e as Error).message);
      setBusyUser(null);
    }
  };

  if (denied) {
    return <p className="empty glass card">{t("admin.denied")}</p>;
  }
  if (!data) {
    return <p className="skeleton">{t("common.loading")}</p>;
  }

  // the same rule the server erases by (lib/admin unnamedGuests)
  const unnamedGuestCount = data.users.filter(
    (u) => u.guest && !u.trusted && u.displayName.trim() === "Believer"
  ).length;
  const switchedOffCount = data.users.filter(
    (u) => u.deactivated && !u.trusted
  ).length;

  return (
    <div className="admin">
      <BackToMenu />
      <h1 className="page-title"><Icon name="tools" /> Admin</h1>
      <p className="subtitle">
        Everything happening across Communion.
      </p>
      <p className="notice admin-mobile-note">
        The tables are wider than a phone — swipe them sideways, or open this
        on a desktop to see every column at once.
      </p>

      <div className="admin-totals">
        {TOTALS.map((item) => (
          <div key={item.key} className="glass card admin-stat">
            <strong>{data.totals[item.key] ?? 0}</strong>
            <small>{item.label}</small>
          </div>
        ))}
      </div>

      {/* What Illumination is costing. An estimate from the token counts at
          list price; Anthropic's console has the bill. */}
      <div className="section-head">
        <h2>Illumination</h2>
      </div>
      <div className="glass card admin-ask">
        {!data.ask.configured && (
          <p className="admin-ask-warn">
            <Icon name="lock" /> No ANTHROPIC_API_KEY is set on this
            deployment, so Illumination is off for everyone. Add it in Vercel → Settings →
            Environment Variables, then redeploy.
          </p>
        )}
        <div className="admin-totals">
          <div className="admin-stat">
            <strong>{data.ask.today.questions}</strong>
            <small>Questions today</small>
          </div>
          <div className="admin-stat">
            <strong>{dollars(data.ask.today.spend)}</strong>
            <small>Spent today</small>
          </div>
          <div className="admin-stat">
            <strong>{data.ask.month.questions}</strong>
            <small>Last 30 days</small>
          </div>
          <div className="admin-stat">
            <strong>{dollars(data.ask.month.spend)}</strong>
            <small>Spent, 30 days</small>
          </div>
        </div>
        <p className="admin-sub">
          Every signed-in account has {data.ask.tiers.standard} a day; set
          anyone to {data.ask.tiers.plus} a day or unlimited in the table
          below. The {data.ask.tiers.standard} and {data.ask.tiers.plus} tiers
          share a ceiling of {data.ask.perApp.toLocaleString()} a day, which
          unlimited readers neither use nor are stopped by. The day turns at
          midnight UTC. Model: {data.ask.model}.
        </p>
      </div>

      {/* Barnabas, the devotional companion in the Journal. Turns and tokens
          rather than dollars: he runs on a different model from Illumination,
          and Anthropic's console has the bill. */}
      <div className="section-head">
        <h2>Barnabas</h2>
      </div>
      <div className="glass card admin-ask">
        <div className="admin-totals">
          <div className="admin-stat">
            <strong>{data.barnabas.people}</strong>
            <small>Accounts with his voice</small>
          </div>
          <div className="admin-stat">
            <strong>{data.barnabas.today.turns}</strong>
            <small>Turns today</small>
          </div>
          <div className="admin-stat">
            <strong>{data.barnabas.month.turns}</strong>
            <small>Turns, 30 days</small>
          </div>
          <div className="admin-stat">
            <strong>
              {Math.round(
                (data.barnabas.month.tokensIn + data.barnabas.month.tokensOut) / 1000
              ).toLocaleString()}
              k
            </strong>
            <small>Tokens, 30 days</small>
          </div>
        </div>
        <p className="admin-sub">
          Every signed-in account can talk with him in writing, build with
          him and share what it builds. Those turns come out of the
          account&rsquo;s day of Illumination questions, at the tier set for
          it in the table below, and count toward the app&rsquo;s day. His
          voice and speaking to him are off until you turn him on for an
          account in the table; owners always have them. An account he is on
          for has {data.barnabas.perDay} turns a day of its own instead, and
          its questions about verses are counted apart. Model:{" "}
          {data.barnabas.model}, which
          is set in Settings, under Barnabas AI. The larger models cost far
          more a turn than Illumination, so watch the bill in Anthropic&rsquo;s
          console.
        </p>
      </div>

      <div className="section-head">
        <h2>People ({data.users.length})</h2>
        {data.viewerIsOwner && unnamedGuestCount > 0 && (
          <button
            type="button"
            className="rsvp-btn danger"
            disabled={!!clearing}
            onClick={() => clearGuests(unnamedGuestCount)}
          >
            <Icon name="trash" />{" "}
            {clearing ?? `Erase ${unnamedGuestCount} “Believer” guests`}
          </button>
        )}
        {data.viewerIsOwner && switchedOffCount > 0 && (
          <button
            type="button"
            className="rsvp-btn danger"
            disabled={!!clearing}
            onClick={() => clearGuests(switchedOffCount, true)}
          >
            <Icon name="trash" />{" "}
            {clearing ?? `Erase ${switchedOffCount} switched-off accounts`}
          </button>
        )}
      </div>
      <div className="glass card admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Type</th>
              <th>Bookmarks</th>
              <th>Push</th>
              <th>Joined</th>
              <th>Last seen</th>
              <th>Trusted</th>
              <th>Illumination</th>
              <th>Barnabas voice</th>
              {data.viewerIsOwner && <th />}
            </tr>
          </thead>
          <tbody>
            {data.users.map((u) => {
              const isMe = u.userId === data.viewerId;
              return (
                <tr key={u.userId} className={u.deactivated ? "admin-off" : ""}>
                  <td>
                    {u.displayName}
                    {u.deactivated && (
                      <span className="admin-off-tag">switched off</span>
                    )}
                    <div className="admin-sub">{u.userId}</div>
                  </td>
                  <td>{u.email ?? "—"}</td>
                  <td>{u.guest ? "guest" : "account"}</td>
                  <td>{u.bookmarks}</td>
                  <td>{u.pushDevices}</td>
                  <td>{date(u.createdAt)}</td>
                  <td>{date(u.lastSignInAt)}</td>
                  <td>
                    {/* the owner can switch it; everyone else only reads it,
                        and nobody switches their own */}
                    {data.viewerIsOwner && !isMe ? (
                      <button
                        type="button"
                        className={`trust-toggle${u.trusted ? " on" : ""}`}
                        role="switch"
                        aria-checked={u.trusted}
                        aria-label={`Admin access for ${u.displayName}`}
                        disabled={busyUser === u.userId}
                        onClick={() => toggleTrust(u)}
                      >
                        <span className="trust-knob" />
                      </button>
                    ) : (
                      <span className="admin-sub">
                        {u.trusted ? (isMe ? "you" : "yes") : "—"}
                      </span>
                    )}
                  </td>
                  <td>
                    {/* the owner's own is always unlimited, and shows as
                        such; accounts only, as the server insists */}
                    {data.viewerIsOwner && !isMe && u.tier ? (
                      <select
                        className="admin-tier"
                        value={u.tier}
                        aria-label={`Illumination for ${u.displayName}`}
                        disabled={busyUser === u.userId}
                        onChange={(e) => setTier(u, e.target.value as Tier)}
                      >
                        <option value="standard">{data.ask.tiers.standard} a day</option>
                        <option value="plus">{data.ask.tiers.plus} a day</option>
                        <option value="unlimited">Unlimited</option>
                      </select>
                    ) : (
                      <span className="admin-sub">
                        {u.tier
                          ? `${tierName(u.tier, data.ask.tiers)}${isMe ? " (you)" : ""}`
                          : "—"}
                      </span>
                    )}
                    {data.ask.people[u.userId] && (
                      <div className="admin-sub">
                        {data.ask.people[u.userId].questions} today ·{" "}
                        {dollars(data.ask.people[u.userId].spend)}
                      </div>
                    )}
                  </td>
                  <td>
                    {/* accounts only, and the owner's own is always on */}
                    {data.viewerIsOwner &&
                    !isMe &&
                    (!u.guest || !data.barnabas.accountsOnly) ? (
                      <button
                        type="button"
                        className={`rsvp-btn${u.barnabas ? " going" : ""}`}
                        disabled={busyUser === u.userId}
                        aria-pressed={u.barnabas}
                        title={
                          u.barnabas
                            ? `Take Barnabas’s voice back from ${u.displayName}`
                            : `Give ${u.displayName} Barnabas’s voice`
                        }
                        onClick={() => toggleBarnabas(u)}
                      >
                        <Icon name={u.barnabas ? "check" : "lock"} />{" "}
                        {u.barnabas ? "On" : "Off"}
                      </button>
                    ) : (
                      <span className="admin-sub">
                        {u.barnabas ? `On${isMe ? " (you)" : ""}` : "—"}
                      </span>
                    )}
                    {data.barnabas.turns[u.userId] ? (
                      <div className="admin-sub">
                        {data.barnabas.turns[u.userId]} turns today
                      </div>
                    ) : null}
                  </td>
                  {data.viewerIsOwner && (
                    <td className="admin-row-actions">
                      {/* Standing in a switched-off account would be standing
                          in an account that cannot do anything — the ticket
                          resolves to an identity lib/auth refuses. */}
                      {!isMe && !u.trusted && !u.deactivated && (
                        <button
                          type="button"
                          className="rsvp-btn"
                          disabled={
                            busyUser === u.userId || !data.takeoverAvailable
                          }
                          title={
                            data.takeoverAvailable
                              ? `Sign in as ${u.displayName}`
                              : "Set ADMIN_SESSION_SECRET to enable this"
                          }
                          onClick={() => takeOver(u)}
                        >
                          <Icon name="person" /> Sign in as
                        </button>
                      )}
                      {/* Never your own row, and never another owner's: the
                          server refuses both, and a button that always fails
                          is worse than no button. */}
                      {!isMe && (
                        <button
                          type="button"
                          className={`rsvp-btn${u.deactivated ? "" : " danger"}`}
                          disabled={busyUser === u.userId}
                          title={
                            u.deactivated
                              ? `Switch ${u.displayName} back on`
                              : `Switch ${u.displayName} off`
                          }
                          onClick={() => toggleActive(u)}
                        >
                          <Icon name={u.deactivated ? "check" : "lock"} />{" "}
                          {u.deactivated ? "Switch on" : "Switch off"}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {data.viewerIsOwner && data.takeovers.length > 0 && (
        <>
          <div className="section-head">
            <h2>Account take-overs</h2>
          </div>
          <div className="glass card admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Stood in by</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {data.takeovers.map((row) => (
                  <tr key={`${row.at}-${row.as}`}>
                    <td>{row.asName}</td>
                    <td>{row.byName}</td>
                    <td>{new Date(row.at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Switching an account off is the largest thing anyone can do to a
          person here, so it is written down for the same reason standing in
          one is: a power with no record of its use is one nobody can be held
          to. Switching back on is logged too — the record is of decisions,
          not only of punishments. */}
      {data.viewerIsOwner && data.deactivations.length > 0 && (
        <>
          <div className="section-head">
            <h2>Accounts switched off</h2>
          </div>
          <div className="glass card admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>What</th>
                  <th>By</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {data.deactivations.map((row) => (
                  <tr key={`${row.at}-${row.user}`}>
                    <td>{row.userName}</td>
                    <td>{row.off ? "switched off" : "switched back on"}</td>
                    <td>{row.byName}</td>
                    <td>{new Date(row.at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
