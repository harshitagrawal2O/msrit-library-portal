"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses, type UIMessage } from "ai";
import { ArrowUp, CalendarPlus, Check, ExternalLink, Loader2, MessageCircle, RotateCcw, Square, X } from "lucide-react";
import { Markdown } from "./markdown";
import { OPEN_EVENT, handoff, parseHash, type OpenDetail } from "./open";
import { RemoteResults, VtuLinkGateCard, VtuSignInCard, browserFlagSet, clearBrowserFlag, isVtuResultLink, type VtuStatus } from "./vtu-cards";
import { looksLikeCredential, CREDENTIAL_REPLY } from "@/lib/sathne/credentials";
import { TOOL_LABELS, type OpenPageOutput, type ReminderOutput, type RemoteOutput, type SendQuestionOutput } from "@/lib/sathne/types";
import { safeHref } from "@/lib/cms/links";
import "./sathne.css";

const STORE = "sathne:messages";
const MAX_CHARS = 1000;
const REMOTE_PROMPT = "Search remote access for deep learning";

const transport = new DefaultChatTransport({
  api: "/api/sathne/chat",
  prepareSendMessagesRequest: ({ id, messages, trigger, messageId, body }) => ({
    body: { ...body, id, messages, trigger, messageId, pageContext: { path: window.location.pathname, title: document.title.slice(0, 120) } },
  }),
});

const STARTERS = [
  { label: "Is the library open now?", prompt: "Is the library open now?" },
  { label: "How do I use e-journals from home?", prompt: "How do I use e-journals from home?" },
  { label: "Where are the course packs?", prompt: "Take me to the course packs" },
  { label: "Search remote access (VTU e-resources)", prompt: REMOTE_PROMPT },
];

type ToolPart = {
  type: string;
  toolCallId: string;
  state: "input-streaming" | "input-available" | "approval-requested" | "approval-responded" | "output-available" | "output-error" | "output-denied";
  input?: Record<string, unknown>;
  output?: unknown;
  approval?: { id: string; approved?: boolean };
};
const isTool = (p: { type: string }): p is ToolPart => p.type.startsWith("tool-");
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Cards that live in the thread but are not chat messages (they are never sent to the server). `after` = number of messages before it. */
type Inline = { id: number; after: number; kind: "signin" | "gate"; query?: string; url?: string };

export function SathneWidget() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [warn, setWarn] = useState("");
  const [vtu, setVtu] = useState<VtuStatus | null>(null);
  const [inline, setInline] = useState<Inline[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const handledNav = useRef(new Set<string>());
  const restored = useRef(new Set<string>());
  const nextId = useRef(1);

  const { messages, sendMessage, setMessages, status, stop, error, regenerate, addToolApprovalResponse } = useChat({
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });
  const busy = status === "submitted" || status === "streaming";

  const sendRef = useRef(sendMessage);
  const busyRef = useRef(busy);
  const countRef = useRef(0);
  const vtuRef = useRef(vtu);
  useEffect(() => {
    sendRef.current = sendMessage;
    busyRef.current = busy;
    countRef.current = messages.length;
    vtuRef.current = vtu;
  });

  const refreshVtu = useCallback(async () => {
    try {
      const r = await fetch("/api/vtu/status", { cache: "no-store" });
      const s = (await r.json()) as VtuStatus;
      setVtu({ signedIn: s.signedIn, name: s.name });
      return s;
    } catch {
      return null;
    }
  }, []);

  const addInline = useCallback((c: Omit<Inline, "id" | "after">) => {
    // One sign-in form at a time: a restored thread may already show one.
    if (c.kind === "signin" && document.querySelector('[role="dialog"] input[type="password"]')) return;
    setInline((l) => [...l, { ...c, id: nextId.current++, after: countRef.current }]);
  }, []);

  const send = useCallback(
    (text: string) => {
      const t = text.trim().slice(0, MAX_CHARS);
      if (!t || busyRef.current) return;
      if (looksLikeCredential(t)) {
        setInput("");
        setWarn(CREDENTIAL_REPLY);
        return;
      }
      setWarn("");
      sendRef.current({ text: t });
      setInput("");
    },
    [],
  );

  /** The "search remote access" chip: sign in first when needed, right in the thread, then search. */
  const remoteChip = useCallback(
    async (prompt: string) => {
      const s = vtuRef.current ?? (await refreshVtu());
      if (s?.signedIn) return send(prompt);
      addInline({ kind: "signin", query: prompt.replace(/^search remote access for\s*/i, "") });
    },
    [addInline, refreshVtu, send],
  );

  const show = useCallback(
    (d: OpenDetail) => {
      setOpen(true);
      void refreshVtu().then((s) => {
        if (d.tab === "remote" && !s?.signedIn) addInline({ kind: "signin" });
      });
      if (d.prompt) setTimeout(() => (/remote access/i.test(d.prompt!) ? void remoteChip(d.prompt!) : send(d.prompt!)), 50);
    },
    [addInline, refreshVtu, remoteChip, send],
  );

  // Open from anywhere: a button event, or a #sathne hash (also handles a click that happened before this loaded).
  useEffect(() => {
    const onOpen = (e: Event) => show((e as CustomEvent<OpenDetail>).detail ?? {});
    const onHash = () => {
      const d = parseHash(window.location.hash);
      if (d) {
        show(d);
        history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    window.addEventListener("hashchange", onHash);
    const h = handoff();
    h.ready = true;
    if (h.pending) {
      const p = h.pending;
      h.pending = undefined;
      setTimeout(() => show(p), 0);
    } else onHash();
    return () => {
      window.removeEventListener(OPEN_EVENT, onOpen);
      window.removeEventListener("hashchange", onHash);
    };
  }, [show]);

  // Restore this tab's conversation.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE) ?? "null");
      if (Array.isArray(saved) && saved.length) {
        for (const m of saved as UIMessage[]) for (const p of m.parts ?? []) if ((p as { toolCallId?: string }).toolCallId) restored.current.add((p as { toolCallId: string }).toolCallId);
        setMessages(saved);
      }
    } catch {
      /* storage unavailable */
    }
  }, [setMessages]);
  useEffect(() => {
    if (busy || !messages.length) return;
    try {
      sessionStorage.setItem(STORE, JSON.stringify(messages.slice(-24)));
    } catch {
      /* storage unavailable */
    }
  }, [messages, busy]);

  // openPage: the browser navigates, once per call, never for a restored conversation.
  useEffect(() => {
    for (const m of messages) {
      if (m.role !== "assistant") continue;
      for (const p of m.parts) {
        if (p.type !== "tool-openPage") continue;
        const tp = p as unknown as ToolPart;
        if (tp.state !== "output-available" || handledNav.current.has(tp.toolCallId) || restored.current.has(tp.toolCallId)) continue;
        handledNav.current.add(tp.toolCallId);
        const out = tp.output as OpenPageOutput | undefined;
        if (!out?.ok || !out.href?.startsWith("/") || out.href.startsWith("//")) continue;
        router.push(out.href);
        if (window.matchMedia("(max-width: 639px)").matches) setTimeout(() => setOpen(false), 400);
      }
    }
  }, [messages, router]);

  // A sign-in that expired during a search: refresh the header chip.
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || busy) return;
    const hit = last.parts.some((p) => p.type === "tool-searchRemoteAccess" && (p as unknown as ToolPart).state === "output-available");
    if (hit) void refreshVtu();
  }, [messages, busy, refreshVtu]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, status, inline]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const wasOpen = useRef(false);
  useEffect(() => {
    // The launcher is only mounted while the panel is closed, so focus returns to it after it appears.
    if (wasOpen.current && !open) launcherRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const close = useCallback(() => setOpen(false), []);

  const signOut = async () => {
    await fetch("/api/vtu/logout", { method: "POST" }).catch(() => {});
    clearBrowserFlag();
    setInline([]);
    await refreshVtu();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== "Tab") return;
    const nodes = [...(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((n) => n.offsetParent !== null);
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // Any link to a VTU proxy page (in a reply or a result card): ask for a VTU sign-in in this browser first, once per tab.
  const onThreadClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a[href]") as HTMLAnchorElement | null;
    if (!a || !isVtuResultLink(a.href) || browserFlagSet()) return;
    e.preventDefault();
    addInline({ kind: "gate", url: a.href });
  };

  const onSignedIn = (query?: string) => {
    void refreshVtu();
    if (query) setTimeout(() => send(`Search remote access for ${query}`), 100);
  };

  const lastText = (() => {
    const m = [...messages].reverse().find((x) => x.role === "assistant");
    return m ? m.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").slice(0, 600) : "";
  })();

  const cardsAfter = (n: number) =>
    inline
      .filter((c) => c.after === n)
      .map((c) =>
        c.kind === "signin" ? (
          <div key={c.id} className="sx-msg sx-bot">
            <VtuSignInCard status={vtu} pendingQuery={c.query} onSignedIn={onSignedIn} />
          </div>
        ) : (
          <div key={c.id} className="sx-msg sx-bot">
            <VtuLinkGateCard url={c.url!} onOpened={() => setInline((l) => l.filter((x) => x.id !== c.id))} />
          </div>
        ),
      );

  return (
    <div className="sx-root">
      {!open && (
        <button ref={launcherRef} type="button" className="sx-launcher" onClick={() => show({})} aria-haspopup="dialog" aria-label="Ask Sathne, the library assistant">
          <MessageCircle aria-hidden size={22} />
          <span>Ask Sathne</span>
        </button>
      )}
      {open && (
        <div ref={panelRef} role="dialog" aria-modal="false" aria-label="Sathne, the library assistant" className="sx-panel" onKeyDown={onKeyDown}>
          <header className="sx-head">
            <div>
              <strong>Sathne</strong>
              <span>Library assistant (AI)</span>
            </div>
            <div className="sx-head-actions">
              {(messages.length > 0 || inline.length > 0) && (
                <button
                  type="button"
                  aria-label="Start a new chat"
                  title="New chat"
                  onClick={() => {
                    stop();
                    setMessages([]);
                    setInline([]);
                    handledNav.current.clear();
                    try {
                      sessionStorage.removeItem(STORE);
                    } catch {
                      /* ignore */
                    }
                  }}
                >
                  <RotateCcw aria-hidden size={18} />
                </button>
              )}
              <button type="button" aria-label="Close Sathne" onClick={close}>
                <X aria-hidden size={20} />
              </button>
            </div>
          </header>
          {vtu?.signedIn && (
            <div className="sx-vtubar">
              <span>
                VTU: signed in as <strong>{vtu.name}</strong>
              </span>
              <button type="button" className="sx-link" onClick={signOut}>
                Sign out
              </button>
            </div>
          )}

          <div className="sx-body" ref={scrollRef} onClick={onThreadClick}>
            {messages.length === 0 && (
              <div className="sx-welcome">
                <p>Hello, I am Sathne, the library&rsquo;s assistant. I am an AI, so please check important details with a librarian. Ask me about opening hours, e-resources, course packs, or search the VTU e-resources.</p>
                <ul>
                  {STARTERS.map((s) => (
                    <li key={s.label}>
                      <button type="button" onClick={() => (s.prompt === REMOTE_PROMPT ? void remoteChip(s.prompt) : send(s.prompt))}>
                        {s.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {cardsAfter(0)}
            {messages.map((m, mi) => (
              <div key={m.id} style={{ display: "contents" }}>
                <div className={m.role === "user" ? "sx-msg sx-user" : "sx-msg sx-bot"}>
                  {m.parts.map((p, i) => {
                    if (p.type === "text") return m.role === "user" ? <p key={i}>{p.text}</p> : <div key={i} className="sx-md"><Markdown text={p.text} /></div>;
                    if (isTool(p)) return <ToolView key={p.toolCallId} part={p} vtu={vtu} onSignedIn={onSignedIn} respond={(id, ok) => addToolApprovalResponse({ id, approved: ok })} />;
                    return null;
                  })}
                </div>
                {cardsAfter(mi + 1)}
              </div>
            ))}
            {warn && (
              <p role="alert" className="sx-notice">
                {warn}
              </p>
            )}
            {busy && (
              <p className="sx-typing">
                <Loader2 aria-hidden size={14} className="sx-spin" /> Sathne is working
              </p>
            )}
            {error && !busy && (
              <p role="alert" className="sx-notice">
                Sathne could not answer just now.{" "}
                <button type="button" className="sx-link" onClick={() => regenerate()}>
                  Try again
                </button>
              </p>
            )}
          </div>
          <div className="sr-only" aria-live="polite" role="status">
            {busy ? "Sathne is working" : lastText}
          </div>

          <form
            className="sx-compose"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <label htmlFor="sx-input" className="sr-only">
              Your question
            </label>
            <textarea
              id="sx-input"
              ref={inputRef}
              value={input}
              maxLength={MAX_CHARS}
              rows={1}
              placeholder="Ask about the library"
              autoComplete="off"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
            />
            {busy ? (
              <button type="button" aria-label="Stop" onClick={() => stop()}>
                <Square aria-hidden size={18} />
              </button>
            ) : (
              <button type="submit" aria-label="Send" disabled={!input.trim()}>
                <ArrowUp aria-hidden size={20} />
              </button>
            )}
          </form>
        </div>
      )}
    </div>
  );
}

function ToolView({ part, vtu, onSignedIn, respond }: { part: ToolPart; vtu: VtuStatus | null; onSignedIn: (query?: string) => void; respond: (id: string, ok: boolean) => void }) {
  const name = part.type.slice(5);
  const labels = TOOL_LABELS[name] ?? { running: "Working", done: "Done" };

  if (name === "sendQuestionToLibrarian") {
    const i = (part.input ?? {}) as Record<string, string | undefined>;
    if (part.state === "approval-requested" && part.approval) {
      return (
        <div className="sx-draft">
          <p>
            <strong>Send this to the librarians?</strong>
          </p>
          <dl>
            <dt>Name</dt>
            <dd>{i.name}</dd>
            <dt>E-mail</dt>
            <dd>{i.email}</dd>
            <dt>Category</dt>
            <dd>{i.category}</dd>
            <dt>Question</dt>
            <dd>{i.question}</dd>
          </dl>
          <div className="sx-row">
            <button type="button" className="sx-btn" onClick={() => respond(part.approval!.id, true)}>
              Send
            </button>
            <button type="button" className="sx-btn sx-btn-2" onClick={() => respond(part.approval!.id, false)}>
              Don&rsquo;t send
            </button>
          </div>
        </div>
      );
    }
    if (part.state === "output-available") return <p className="sx-chip"><Check aria-hidden size={14} /> {(part.output as SendQuestionOutput).message}</p>;
    if (part.state === "output-denied") return <p className="sx-chip">Not sent.</p>;
  }

  if (part.state === "output-available") {
    if (name === "openPage") {
      const o = part.output as OpenPageOutput;
      const href = o.ok && o.href ? safeHref(o.href) : null;
      if (href && /^https?:/i.test(href))
        return (
          <a className="sx-btn sx-btn-link" href={href} target="_blank" rel="noopener noreferrer">
            Open {o.label ?? "link"} <ExternalLink aria-hidden size={14} />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        );
    }
    if (name === "makeReminder") {
      const o = part.output as ReminderOutput;
      return (
        <a className="sx-btn sx-btn-link" href={o.url} target="_blank" rel="noopener noreferrer">
          <CalendarPlus aria-hidden size={14} /> Add &ldquo;{o.title}&rdquo; to Google Calendar
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      );
    }
    if (name === "searchRemoteAccess") {
      const o = part.output as RemoteOutput;
      if (o.needsLogin) {
        const q = typeof part.input?.query === "string" ? part.input.query : undefined;
        return <VtuSignInCard status={vtu} pendingQuery={q} onSignedIn={onSignedIn} />;
      }
      if ("publishers" in o && o.publishers.length) return <RemoteResults out={o} />;
    }
    return <p className="sx-chip"><Check aria-hidden size={14} /> {labels.done}</p>;
  }
  if (part.state === "output-error") return <p className="sx-chip sx-chip-bad">{labels.running} failed</p>;
  return (
    <p className="sx-chip">
      <Loader2 aria-hidden size={14} className="sx-spin" /> {labels.running}...
    </p>
  );
}
