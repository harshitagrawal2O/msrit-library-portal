export const OPEN_EVENT = "sathne:open";
export type OpenDetail = { prompt?: string; tab?: "chat" | "remote" };

type Handoff = { ready: boolean; pending?: OpenDetail };
declare global {
  interface Window {
    __sathne?: Handoff;
  }
}

/** Shared between this module and the lazily loaded widget. */
export function handoff(): Handoff {
  return (window.__sathne ??= { ready: false });
}

/** Opens Sathne from anywhere on the public site, optionally sending a first message or showing the Remote access tab. */
export function openSathne(detail: OpenDetail = {}) {
  const h = handoff();
  if (!h.ready) h.pending = detail;
  window.dispatchEvent(new CustomEvent<OpenDetail>(OPEN_EVENT, { detail }));
}

/** `#sathne` opens the chat, `#sathne=<question>` opens it and asks the question, `#sathne-remote` opens Remote access. */
export function parseHash(hash: string): OpenDetail | null {
  if (hash === "#sathne-remote") return { tab: "remote" };
  if (hash === "#sathne") return {};
  if (hash.startsWith("#sathne=")) {
    try {
      const prompt = decodeURIComponent(hash.slice(8)).slice(0, 300).trim();
      return prompt ? { prompt } : {};
    } catch {
      return {};
    }
  }
  return null;
}
