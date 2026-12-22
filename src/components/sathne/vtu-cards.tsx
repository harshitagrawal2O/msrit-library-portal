"use client";

import { useId, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { RemoteOutput } from "@/lib/sathne/types";

export const VTU_SIGN_IN = "https://access.vtuconsortium.com/msrit";
const FLAG = "sathne:vtu-browser";
const FOUR_HOURS = 4 * 3600_000;

export type VtuStatus = { signedIn: boolean; name: string | null };

/** The reader said they are signed in at VTU in this browser (per tab, valid 4 hours like VTU's own sign-in). */
export function browserFlagSet(): boolean {
  try {
    const t = Number(sessionStorage.getItem(FLAG));
    return t > 0 && Date.now() - t < FOUR_HOURS;
  } catch {
    return false;
  }
}
export function setBrowserFlag() {
  try {
    sessionStorage.setItem(FLAG, String(Date.now()));
  } catch {
    /* storage unavailable: the step is simply shown again */
  }
}
export function clearBrowserFlag() {
  try {
    sessionStorage.removeItem(FLAG);
  } catch {
    /* ignore */
  }
}

/** True for a result link on VTU's proxy domain (not the VTU sign-in page itself). */
export function isVtuResultLink(href: string): boolean {
  try {
    const u = new URL(href, window.location.href);
    return /^[a-z0-9-]+\.access\.vtuconsortium\.com$/i.test(u.hostname);
  } catch {
    return false;
  }
}

export const openNewTab = (url: string) => {
  window.open(url, "_blank", "noopener,noreferrer");
};

/**
 * Inline VTU sign-in. The password is read from the field, sent once to this site's server (which forwards it to VTU) and
 * the field is cleared straight away. It is never put in React state, storage or the chat.
 */
export function VtuSignInCard({ status, pendingQuery, onSignedIn }: { status: VtuStatus | null; pendingQuery?: string; onSignedIn: (query?: string) => void }) {
  const uid = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const username = emailRef.current?.value.trim() ?? "";
    const password = passRef.current?.value ?? "";
    if (!username || !password) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/vtu/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
      if (passRef.current) passRef.current.value = "";
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (r.ok && d.ok) {
        if (emailRef.current) emailRef.current.value = "";
        setDone(true);
        onSignedIn(pendingQuery);
      } else setError(d.error ?? "Sign in failed.");
    } catch {
      if (passRef.current) passRef.current.value = "";
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  // `done` only bridges the moment between a successful sign-in and the status refresh; a known signed-out status wins.
  if (status ? status.signedIn : done) {
    return (
      <div className="sx-card-box">
        <p className="sx-card-title">VTU: signed in{status?.name ? ` as ${status.name}` : ""}</p>
        <p className="sx-muted">To open articles, you also need to be signed in at VTU in this browser (it stays valid for 4 hours).</p>
        <button
          type="button"
          className="sx-btn sx-btn-2"
          onClick={() => {
            openNewTab(VTU_SIGN_IN);
          }}
        >
          Also sign in at VTU in this browser <ExternalLink aria-hidden size={14} />
          <span className="sr-only"> (opens in a new tab)</span>
        </button>
      </div>
    );
  }
  return (
    <form className="sx-card-box" onSubmit={submit} autoComplete="off">
      <p className="sx-card-title">Sign in to VTU remote access</p>
      <p className="sx-muted">Use your own VTU Consortium e-mail and password (not the library&rsquo;s). The password goes once to VTU through this server and is not stored.</p>
      {pendingQuery && <p className="sx-muted">I will search for &ldquo;{pendingQuery}&rdquo; as soon as you are in.</p>}
      <label htmlFor={`${uid}-e`}>VTU e-mail</label>
      <input id={`${uid}-e`} ref={emailRef} type="email" name="vtu-email" autoComplete="off" required maxLength={200} spellCheck={false} />
      <label htmlFor={`${uid}-p`}>VTU password</label>
      <input id={`${uid}-p`} ref={passRef} type="password" name="vtu-password" autoComplete="off" required maxLength={200} />
      {error && (
        <p role="alert" className="sx-notice">
          {error}
        </p>
      )}
      <button type="submit" className="sx-btn" disabled={busy}>
        {busy ? "Signing in..." : "Sign in to VTU"}
      </button>
    </form>
  );
}

/** Shown when a VTU result link is tapped and the reader has not confirmed a VTU sign-in in this browser. */
export function VtuLinkGateCard({ url, onOpened }: { url: string; onOpened: () => void }) {
  return (
    <div className="sx-card-box">
      <p className="sx-card-title">Sign in at VTU in this browser first</p>
      <p className="sx-muted">Articles open on VTU&rsquo;s own site, which needs its own sign-in in this browser. It stays valid for 4 hours.</p>
      <div className="sx-stack">
        <button type="button" className="sx-btn sx-btn-2" onClick={() => openNewTab(VTU_SIGN_IN)}>
          Open VTU sign-in <ExternalLink aria-hidden size={14} />
          <span className="sr-only"> (opens in a new tab)</span>
        </button>
        <button
          type="button"
          className="sx-btn"
          onClick={() => {
            setBrowserFlag();
            openNewTab(url);
            onOpened();
          }}
        >
          I&rsquo;m signed in, open the article
        </button>
      </div>
    </div>
  );
}

const nf = new Intl.NumberFormat("en-IN");

/** Compact per-publisher result cards for a searchRemoteAccess tool result. Links to VTU's proxy are gated by the widget. */
export function RemoteResults({ out }: { out: Extract<RemoteOutput, { publishers: unknown }> }) {
  return (
    <div className="sx-remote-cards">
      {out.publishers.map((p) => (
        <section key={p.name} className="sx-pub" aria-label={p.name}>
          <h3>
            {p.name}
            <span className="sx-count">{p.status === "link_only" ? "own search" : p.count !== null ? `${nf.format(p.count)} found` : ""}</span>
          </h3>
          {p.status === "link_only" && p.searchUrl ? (
            <>
              <a className="sx-btn sx-btn-2 sx-btn-block" href={p.searchUrl} target="_blank" rel="noopener noreferrer">
                Search on {p.name === "IEEE" ? "IEEE Xplore" : p.name} (opens in VTU) <ExternalLink aria-hidden size={14} />
              </a>
              <p className="sx-muted">{p.note}</p>
            </>
          ) : (
            <>
              {p.status !== "ok" && <p className="sx-muted">{p.note ?? (p.status === "empty" ? "No results for this search." : p.status === "timeout" ? "This publisher took too long to answer." : "VTU returned nothing from this publisher.")}</p>}
              <ul>
                {p.results.map((r, i) => (
                  <li key={`${r.url}-${i}`} className="sx-card">
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noopener noreferrer">
                        {r.title}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      <span className="sx-title">{r.title}</span>
                    )}
                    <span className="sx-meta">{[r.type, r.date, r.doi && `DOI ${r.doi}`].filter(Boolean).join(" · ")}</span>
                    {r.authors && <span className="sx-meta">{r.authors.length > 100 ? r.authors.slice(0, 97) + "..." : r.authors}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ))}
      <p className="sx-note">
        <a href={out.searchUrl} target="_blank" rel="noopener noreferrer">
          See the full VTU search <ExternalLink aria-hidden size={12} />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </div>
  );
}
