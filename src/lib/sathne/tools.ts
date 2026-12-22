import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { take } from "@/lib/rate-limit";
import { SessionExpired, remoteSearchLink, REMOTE_SIGN_IN_URL, validPublisherIds, vtuFederatedSearch, type Cookies } from "@/lib/vtu/client";
import { PUBLISHERS } from "@/lib/vtu/parse";
import { findPerson, getLibraryInfo, getOpeningHours, makeReminder, readPage, resolveOpenPage, searchCatalogue, searchSite, sendQuestion } from "./knowledge";
import type { PageContext, RemoteOutput } from "./types";

export type SathneContext = {
  clientKey: string;
  page?: PageContext;
  lang?: string;
  /** Upstream VTU cookies from the reader's own `vtu_session` cookie, when they have signed in. Never sent to the model. */
  vtu?: Cookies | null;
};

const topics = ["libraries", "contact", "rules", "borrowing", "fines", "membership", "services"] as const;

/** Runs the federated search for Sathne: top results per publisher only. Never throws. */
export async function remoteSearchForTool(ctx: SathneContext, query: string, publisherNames?: string[]): Promise<RemoteOutput> {
  if (!ctx.vtu) {
    return { needsLogin: true, signInUrl: REMOTE_SIGN_IN_URL, message: "The user is not signed in to VTU. The chat now shows them a sign-in card; tell them in one sentence to sign in there and that you will search right after. Never ask for a password in chat." };
  }
  const lim = take(`vtu-search:${ctx.clientKey}`, 20, 60_000);
  const searchUrl = remoteSearchLink(query);
  if (!lim.ok) return { query, searchUrl, publishers: [], message: "Too many remote access searches. Try again in a minute." };
  const wanted = publisherNames?.length
    ? PUBLISHERS.filter((p) => publisherNames.some((n) => p.name.toLowerCase().includes(n.toLowerCase()) || n.toLowerCase().includes(p.name.split(" ")[0].toLowerCase()))).map((p) => p.id)
    : undefined;
  try {
    const out = await vtuFederatedSearch(ctx.vtu, query, validPublisherIds(wanted), 1);
    return {
      query,
      searchUrl,
      publishers: out.publishers.map((p) => ({
        name: p.name,
        count: p.count,
        status: p.status,
        note: p.note,
        searchUrl: p.searchUrl,
        results: p.results.slice(0, 3).map((r) => ({ title: r.title, authors: r.authors.slice(0, 120), date: r.date, type: r.type, doi: r.doi, url: r.url })),
      })),
    };
  } catch (e) {
    if (e instanceof SessionExpired) return { needsLogin: true, signInUrl: REMOTE_SIGN_IN_URL, message: "The VTU session has expired. The chat shows a sign-in card; tell them in one sentence to sign in again." };
    return { query, searchUrl, publishers: [], message: "The VTU service did not answer. Offer the search link instead." };
  }
}

/** The actions Sathne can take. Everything is read-only except sendQuestionToLibrarian, which needs the user's approval. */
export function createSathneTools(ctx: SathneContext) {
  return {
    searchSite: tool({
      description: "Search this library website's published pages (services, rules, e-resources, course packs, research support, departments). Use it for anything about where to find something on the site.",
      inputSchema: z.object({ query: z.string().min(2).max(120).describe("Keywords, for example 'plagiarism check', 'NPTEL', 'question papers'") }),
      execute: async ({ query }) => searchSite(query),
    }),
    readPage: tool({
      description: "Read what a published page of this website says. Use it for details of a specific page and when the user says 'this page' or 'here'. Leave path empty to read the page the user is on.",
      inputSchema: z.object({ path: z.string().max(200).optional().describe("Site path such as /about-library-team. Omit for the current page.") }),
      execute: async ({ path }) => readPage(path || ctx.page?.path || "/"),
    }),
    getOpeningHours: tool({
      description: "Get the library's opening hours and whether it is open right now (India time), with examination-period and circulation hours.",
      inputSchema: z.object({}),
      execute: async () => getOpeningHours(),
    }),
    getLibraryInfo: tool({
      description: "Official library information: the six libraries, contact details, rules, borrowing, fines, membership and services.",
      inputSchema: z.object({ topic: z.enum(topics) }),
      execute: async ({ topic }) => getLibraryInfo(topic),
    }),
    searchCatalogue: tool({
      description: "Prepare a link to search the library catalogue (books, journals, theses) for a title, author or subject. You cannot see the catalogue's results; give the user the link.",
      inputSchema: z.object({ query: z.string().min(2).max(120).describe("Title, author, ISBN or subject words") }),
      execute: async ({ query }) => searchCatalogue(query),
    }),
    findPerson: tool({
      description: "Find people on the library team page: the chief librarian, deputy librarians, assistants and so on.",
      inputSchema: z.object({ query: z.string().min(2).max(80).describe("A name or a role, for example 'chief librarian'") }),
      execute: async ({ query }) => findPerson(query),
    }),
    openPage: tool({
      description: "Take the user to a page of this website, or to the catalogue, remote access, question papers or handbook. Use it when they ask to be taken somewhere. The browser opens site pages itself; external sites get an Open button.",
      inputSchema: z.object({ target: z.string().min(2).max(120).describe("A path such as /course-packs, or a name such as 'remote access'") }),
      execute: async ({ target }) => resolveOpenPage(target),
    }),
    makeReminder: tool({
      description: "Prepare a Google Calendar reminder link the user can click (return books, a deadline). Work out the date from today's date in your instructions. Nothing is created until the user clicks.",
      inputSchema: z.object({
        title: z.string().min(3).max(120),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD, India date"),
        time: z.string().regex(/^\d{2}:\d{2}$/).optional().describe("HH:MM 24-hour India time; omit for all day"),
        details: z.string().max(300).optional(),
      }),
      execute: async (input) => makeReminder(input),
    }),
    sendQuestionToLibrarian: tool({
      description: "E-mail a question to the librarians for the user. Use only after the user has given their name, e-mail and category and you could not answer. The user sees the draft and must approve before anything is sent.",
      inputSchema: z.object({
        name: z.string().min(2).max(100),
        email: z.email().max(120),
        category: z.enum(["Students", "Teaching Staff", "Non Teaching Staff", "Others"]),
        question: z.string().min(10).max(2000).describe("The question, written so a librarian can answer without asking again"),
        memberId: z.string().max(40).optional(),
        topic: z.string().max(80).optional(),
      }),
      needsApproval: true,
      execute: async (input) => sendQuestion(input, ctx.clientKey),
    }),
    searchRemoteAccess: tool({
      description:
        "Search the VTU Consortium e-resources (Springer, IEEE, Emerald, ScienceDirect, EBSCO, Taylor & Francis, Cambridge) for journal articles and book chapters. Works only if the user has signed in to VTU in the chat; otherwise it returns needsLogin (the chat then shows a sign-in card). IEEE and ScienceDirect are not covered by VTU's combined search: they come back with status link_only and a searchUrl instead of results. The app shows all results as cards, so you only summarise.",
      inputSchema: z.object({
        query: z.string().min(2).max(150).describe("Topic keywords, for example 'deep learning'"),
        publishers: z.array(z.string().max(40)).max(7).optional().describe("Optional publisher names to limit the search, e.g. ['Springer','EBSCO']"),
      }),
      execute: async ({ query, publishers }) => remoteSearchForTool(ctx, query, publishers),
    }),
    remoteAccessLink: tool({
      description: "A safe link to the VTU Consortium federated search for a keyword, which the user opens and signs in to on VTU's own site. Use it when they are not signed in or the search failed.",
      inputSchema: z.object({ query: z.string().min(2).max(150) }),
      execute: async ({ query }) => ({ query, searchUrl: remoteSearchLink(query), signInUrl: REMOTE_SIGN_IN_URL }),
    }),
  };
}
