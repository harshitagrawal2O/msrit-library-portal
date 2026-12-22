/** Contract between Sathne's server tools and the chat widget. Tool parts in UI messages are named `tool-<toolName>`. */

export const SATHNE_NAME = "Sathne";

export type SiteHit = { title: string; href: string; snippet: string };
export type SearchSiteOutput = { query: string; results: SiteHit[] };
export type ReadPageOutput = { ok: boolean; path: string; title?: string; text?: string; links?: { label: string; href: string }[]; message?: string };
export type OpeningHoursOutput = {
  now: string;
  openNow: boolean;
  status: string;
  regular: { days: string; time: string }[];
  exam: { days: string; time: string }[];
  circulation: { days: string; time: string }[];
  link: { label: string; href: string };
};
export type LibraryInfoTopic = "libraries" | "contact" | "rules" | "borrowing" | "fines" | "membership" | "services";
export type LibraryInfoOutput = { topic: LibraryInfoTopic; text: string; links: { label: string; href: string }[] };
export type CatalogueOutput = { query: string; opacUrl: string; note: string };
export type FindPersonOutput = { query: string; results: { text: string }[]; page: string };
export type OpenPageOutput = { ok: boolean; href?: string; label?: string; message?: string };
export type SendQuestionOutput = { sent: boolean; message: string };
export type ReminderOutput = { title: string; when: string; url: string };
export type RemoteOutput =
  | { needsLogin: true; signInUrl: string; message: string }
  | {
      needsLogin?: false;
      expired?: boolean;
      query: string;
      searchUrl: string;
      publishers: { name: string; count: number | null; status: string; note?: string; searchUrl?: string; results: { title: string; authors: string; date: string; type: string; doi: string; url: string }[] }[];
      message?: string;
    };

/** What the widget sends with every chat request so Sathne knows where the user is. */
export type PageContext = { path: string; title: string };

export const TOOL_LABELS: Record<string, { running: string; done: string }> = {
  searchSite: { running: "Searching the website", done: "Searched the website" },
  readPage: { running: "Reading the page", done: "Read the page" },
  getOpeningHours: { running: "Checking opening hours", done: "Checked opening hours" },
  getLibraryInfo: { running: "Looking up library information", done: "Looked up library information" },
  searchCatalogue: { running: "Preparing the catalogue search", done: "Prepared the catalogue search" },
  findPerson: { running: "Looking up the library team", done: "Looked up the library team" },
  openPage: { running: "Opening the page", done: "Opened the page" },
  makeReminder: { running: "Preparing a reminder", done: "Reminder ready" },
  sendQuestionToLibrarian: { running: "Sending your question", done: "Question handled" },
  searchRemoteAccess: { running: "Searching VTU remote access", done: "Searched VTU remote access" },
  remoteAccessLink: { running: "Preparing the VTU link", done: "Prepared the VTU link" },
};
