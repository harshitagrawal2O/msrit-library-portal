import "server-only";
import { audit } from "@/lib/audit";
import { external, hours as extraHours, libraries } from "@/content/home-data";
import { scheduleFromHours } from "@/lib/hours";
import { sendMail } from "@/lib/mailer";
import { take } from "@/lib/rate-limit";
import { getSetting } from "@/lib/settings";
import { findPage, loadPages, normalisePath } from "./pages";
import type {
  CatalogueOutput,
  FindPersonOutput,
  LibraryInfoOutput,
  LibraryInfoTopic,
  OpenPageOutput,
  OpeningHoursOutput,
  ReadPageOutput,
  ReminderOutput,
  SearchSiteOutput,
  SendQuestionOutput,
} from "./types";

/** The data behind Sathne's tools. Published public content and public settings only. */

const STOP = new Set(["the", "a", "an", "of", "to", "for", "in", "on", "and", "or", "is", "are", "how", "do", "i", "me", "my", "can", "what", "where", "with", "from", "about", "library", "msrit", "get", "use", "need", "want", "help", "please", "find", "show", "give", "tell"]);
const words = (q: string) => q.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 1 && !STOP.has(w));

/* Website search */

export async function searchSite(query: string, limit = 6): Promise<SearchSiteOutput> {
  const ws = words(query);
  if (!ws.length) return { query, results: [] };
  const docs = await loadPages();
  const scored: { d: (typeof docs)[number]; score: number; snippet: string }[] = [];
  for (const d of docs) {
    const title = d.title.toLowerCase();
    const body = d.text.toLowerCase();
    let score = 0;
    let hit = 0;
    for (const w of ws) {
      const inTitle = title.includes(w);
      const n = body.split(w).length - 1;
      if (inTitle) score += 12;
      if (n > 0) score += 3 + Math.min(n, 5);
      if (inTitle || n > 0) hit++;
    }
    if (!hit) continue;
    if (hit === ws.length) score += 10;
    const line = d.lines.find((l) => ws.some((w) => l.toLowerCase().includes(w))) ?? d.lines[0] ?? "";
    scored.push({ d, score, snippet: line.slice(0, 180) });
  }
  scored.sort((a, b) => b.score - a.score);
  return { query, results: scored.slice(0, limit).map((s) => ({ title: s.d.title, href: s.d.path, snippet: s.snippet })) };
}

export async function readPage(path: string): Promise<ReadPageOutput> {
  const p = normalisePath(path || "/");
  const d = await findPage(p);
  if (!d) {
    return { ok: false, path: p, message: p === "/" ? "The home page shows opening hours, the six libraries, services and e-resources; ask me about any of them." : "I could not find a published page at that address." };
  }
  return { ok: true, path: d.path, title: d.title, text: d.text.slice(0, 5000), links: d.links.slice(0, 25) };
}

/* Opening hours (India time) */

const DAYNAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const clock = (m: number) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${m >= 720 ? "PM" : "AM"}`;

export async function getOpeningHours(now = new Date()): Promise<OpeningHoursOutput> {
  const regular = await getSetting("site.hours");
  const schedule = scheduleFromHours(regular) ?? extraHours.fallbackSchedule;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = DAYNAMES.indexOf(get("weekday"));
  const mins = (parseInt(get("hour"), 10) % 24) * 60 + parseInt(get("minute"), 10);
  const today = schedule[day];
  let openNow = false;
  let status = "Closed today";
  if (today) {
    openNow = mins >= today[0] && mins < today[1];
    status = openNow ? `Open now, until ${clock(today[1])}` : mins < today[0] ? `Closed, opens at ${clock(today[0])}` : "Closed for today";
  }
  return {
    now: now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", hour: "numeric", minute: "2-digit", hour12: true }),
    openNow,
    status,
    regular,
    exam: extraHours.exam,
    circulation: extraHours.circulation,
    link: { label: "Contact and hours", href: "/contact-us" },
  };
}

/* General information */

const TOPIC_QUERY: Record<Exclude<LibraryInfoTopic, "libraries" | "contact">, string> = {
  rules: "rules conduct library",
  borrowing: "borrowing issue return limit",
  fines: "fine overdue lost",
  membership: "membership",
  services: "services facilities",
};

export async function getLibraryInfo(topic: LibraryInfoTopic): Promise<LibraryInfoOutput> {
  if (topic === "libraries") {
    return {
      topic,
      text: libraries.map((l) => `${l.name}: ${l.location}. ${l.disciplines}. ${l.seats} seats.`).join("\n"),
      links: [{ label: "About the library", href: "/about-msrit-library" }],
    };
  }
  if (topic === "contact") {
    const c = await getSetting("site.contact");
    return {
      topic,
      text: [c.email && `Email: ${c.email}`, c.phone && `Phone: ${c.phone}`, c.address.length && `Address: ${c.address.join(", ")}`].filter(Boolean).join("\n"),
      links: [{ label: "Ask a librarian", href: "/ask-a-librarian" }, { label: "Contact us", href: "/contact-us" }],
    };
  }
  const hits = (await searchSite(TOPIC_QUERY[topic], 2)).results;
  if (!hits.length) return { topic, text: "The website has no published page on this yet. Please ask a librarian.", links: [{ label: "Ask a librarian", href: "/ask-a-librarian" }] };
  const page = await readPage(hits[0].href);
  return { topic, text: (page.text ?? "").slice(0, 1800), links: hits.map((h) => ({ label: h.title, href: h.href })) };
}

/* Catalogue: a link to the library's own search, nothing is scraped */

export async function searchCatalogue(query: string): Promise<CatalogueOutput> {
  const base = await getSetting("site.opacSearchUrl");
  let opacUrl = base;
  try {
    const u = new URL(base);
    u.searchParams.set("q", query.slice(0, 120));
    opacUrl = u.toString();
  } catch {
    /* settings value is not a URL: leave it as is */
  }
  return { query, opacUrl, note: "This opens the library catalogue (Koha OPAC) with your search. I cannot see its results or availability myself." };
}

/* The library team, read from the published team page */

export async function findPerson(query: string): Promise<FindPersonOutput> {
  const page = "/about-library-team";
  const ws = words(query).filter((w) => !["dr", "mr", "mrs", "ms", "prof", "who", "team"].includes(w));
  const doc = await findPage(page);
  if (!doc) return { query, results: [], page };
  const role = /librarian|head|chief|deputy|assistant|leadership|advisor/i.test(query);
  const lines = doc.lines.filter((l) => l.length < 300);
  const hit = lines.filter((l) => (ws.length ? ws.some((w) => l.toLowerCase().includes(w)) : role));
  return { query, results: hit.slice(0, 8).map((text) => ({ text })), page };
}

/* Taking the user to a page: only published paths or the fixed public shortcuts */

export async function resolveOpenPage(target: string): Promise<OpenPageOutput> {
  const t = target.trim();
  const key = t.toLowerCase();
  const remote = await getSetting("site.remoteAccessUrl");
  const shortcuts: [string, { href: string; label: string }][] = [
    ["remote access", { href: "/remote-access", label: "Remote access (VTU Consortium)" }],
    ["vtu", { href: "/remote-access", label: "Remote access (VTU Consortium)" }],
    ["catalogue", { href: (await getSetting("site.opacSearchUrl")).replace(/\/cgi-bin\/.*$/, "/"), label: "Library catalogue" }],
    ["opac", { href: (await getSetting("site.opacSearchUrl")).replace(/\/cgi-bin\/.*$/, "/"), label: "Library catalogue" }],
    ["question paper", { href: external.questionPapers, label: "Previous question papers" }],
    ["handbook", { href: external.handbook, label: "Library handbook" }],
  ];
  for (const [k, v] of shortcuts) if (key.includes(k)) return { ok: true, ...v };
  void remote;
  const internal = [["course pack", "/course-packs"], ["coursepack", "/course-packs"], ["departments", "/departments"], ["ask a librarian", "/ask-a-librarian"]] as const;
  for (const [k, href] of internal) if (key.includes(k)) return { ok: true, href, label: k };
  if (t.startsWith("/")) {
    const p = normalisePath(t);
    const d = await findPage(p);
    if (d) return { ok: true, href: d.path, label: d.title };
    if (p === "/" || p === "/course-packs" || p === "/departments") return { ok: true, href: p, label: p };
  }
  const best = (await searchSite(t, 1)).results[0];
  if (best) return { ok: true, href: best.href, label: best.title };
  return { ok: false, message: "I could not find a page matching that on this website." };
}

/* Calendar reminder: a Google Calendar link the user clicks */

export function makeReminder(input: { title: string; date: string; time?: string; details?: string }): ReminderOutput {
  const d = input.date.replace(/-/g, "");
  let dates: string;
  let when: string;
  if (input.time) {
    const start = Number(input.time.slice(0, 2)) * 60 + Number(input.time.slice(3, 5));
    const end = Math.min(start + 30, 23 * 60 + 59);
    const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}${String(m % 60).padStart(2, "0")}00`;
    dates = `${d}T${hm(start)}/${d}T${hm(end)}`;
    when = `${input.date} ${input.time} IST`;
  } else {
    const next = new Date(`${input.date}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    dates = `${d}/${next.toISOString().slice(0, 10).replace(/-/g, "")}`;
    when = input.date;
  }
  const url =
    "https://calendar.google.com/calendar/render?action=TEMPLATE" +
    `&text=${encodeURIComponent(input.title)}&dates=${dates}&ctz=Asia%2FKolkata&details=${encodeURIComponent(input.details ?? "Set from the MSRIT Library website")}`;
  return { title: input.title, when, url };
}

/* Question to the librarians (only after the user approves in the widget) */

export type QuestionInput = { name: string; email: string; category: string; question: string; memberId?: string; topic?: string };

export async function sendQuestion(input: QuestionInput, clientKey: string): Promise<SendQuestionOutput> {
  const lim = take(`sathne-question:${clientKey}`, 3, 10 * 60_000);
  if (!lim.ok) return { sent: false, message: "Too many questions in a short time. Please try again in a few minutes." };
  const contact = await getSetting("site.contact");
  if (!contact.email) return { sent: false, message: "The library e-mail address is not set up yet. Please use the Ask a Librarian page." };
  const text = [
    "Sent through Sathne, the website assistant.",
    "",
    `Name: ${input.name}`,
    `Category: ${input.category}`,
    input.memberId ? `USN / Employee ID: ${input.memberId}` : null,
    `Email: ${input.email}`,
    input.topic ? `Topic: ${input.topic}` : null,
    "",
    input.question,
  ]
    .filter((l) => l !== null)
    .join("\n");
  try {
    const res = await sendMail({ to: contact.email, replyTo: input.email, subject: `Ask a Librarian (via Sathne): ${input.topic ?? "General question"}: ${input.name}`, text });
    if (!res.ok) return { sent: false, message: `E-mail delivery is not set up yet. Please write to ${contact.email} directly.` };
    await audit({ actor: { name: "Sathne visitor" }, action: "sathne.question", targetType: "mail", details: { category: input.category, length: input.question.length } });
    return { sent: true, message: `Sent. The librarians will reply to ${input.email}.` };
  } catch {
    return { sent: false, message: `It could not be sent right now. Please write to ${contact.email} directly.` };
  }
}
