import "server-only";
import type { UIMessageStreamWriter } from "ai";
import { REMOTE_SIGN_IN_URL } from "@/lib/vtu/client";
import { findPerson, getLibraryInfo, getOpeningHours, searchCatalogue, searchSite } from "./knowledge";
import type { LibraryInfoTopic } from "./types";

/**
 * Rules-based Sathne, used when there is no Groq key or the model fails before answering. It calls the same knowledge
 * functions (so the widget shows the same activity chips) and answers from the results: site search, hours, contacts.
 */
let counter = 0;
const id = (p: string) => `${p}-${Date.now().toString(36)}-${counter++}`;

async function run<T>(writer: UIMessageStreamWriter, toolName: string, input: unknown, fn: () => T | Promise<T>): Promise<T> {
  const toolCallId = id("call");
  writer.write({ type: "tool-input-available", toolCallId, toolName, input });
  const output = await fn();
  writer.write({ type: "tool-output-available", toolCallId, output });
  return output;
}

function say(writer: UIMessageStreamWriter, text: string) {
  const tid = id("text");
  writer.write({ type: "text-start", id: tid });
  for (let i = 0; i < text.length; i += 48) writer.write({ type: "text-delta", id: tid, delta: text.slice(i, i + 48) });
  writer.write({ type: "text-end", id: tid });
}

const infoTopics: [RegExp, LibraryInfoTopic][] = [
  [/\b(fine|fines|penalt|overdue|late fee|lost|damage)/, "fines"],
  [/\b(borrow|issue|lend|limit|how many books|renew)/, "borrowing"],
  [/\b(rule|rules|allowed|policy|policies|conduct)/, "rules"],
  [/\b(member|membership|join|register|id card)/, "membership"],
  [/\b(contact|email|e-mail|phone number|address|reach)/, "contact"],
  [/\b(libraries|branch|floor|where is|location|seats)/, "libraries"],
  [/\b(service|services|facility|facilities|printing|scan|illb\b)/, "services"],
];

const FILLER = /\b(please|can you|could you|i want|i need|i am looking for|looking for|do you have|is there|are there|find me|find|search for|search|show me|show|get me|books?|on|about|by|for|the|a|an|any|some|available|related to|regarding)\b/gi;
const topicOf = (text: string) => text.replace(FILLER, " ").replace(/[?!.,]/g, " ").replace(/\s+/g, " ").trim();
const lines = (rows: { days: string; time: string }[]) => rows.map((r) => `${r.days}: ${r.time}`).join("; ");

export async function runFallback(writer: UIMessageStreamWriter, userText: string) {
  const text = userText.toLowerCase();

  if (/^\s*(hi|hello|hey|namaste|namaskara|good (morning|afternoon|evening))\b/.test(text) && text.length < 40) {
    return say(writer, "Hello, I'm Sathne, the library's assistant. I can check opening hours, point you to e-resources and the catalogue, and find pages on this website. What do you need?");
  }
  if (/^\s*(thanks|thank you|thx)\b/.test(text) && text.length < 40) return say(writer, "You're welcome. Ask me anything else about the library.");
  if (/\b(poem|poetry|joke|jokes|song|lyrics|story|essay|recipe|horoscope|weather|cricket score)\b/.test(text)) {
    return say(writer, "I can only help with the library. I can check opening hours or search this website for a topic.");
  }

  if (/\b(open|opens|opening|close|closes|closing|timing|timings|hours)\b/.test(text) && !/book|journal|find/.test(text)) {
    const h = await run(writer, "getOpeningHours", {}, () => getOpeningHours());
    return say(writer, `${h.openNow ? "Yes, the library is open." : "The library is closed right now."} ${h.status}.\n\n- Regular days: ${lines(h.regular)}\n- During examinations: ${lines(h.exam)}\n- Issue and return counter: ${lines(h.circulation)}`);
  }

  if (/\b(remote access|vtu|from home|off.?campus|outside campus|ieee|springer|emerald|ebsco|sciencedirect)\b/.test(text)) {
    return say(writer, `To use the subscribed e-resources off campus, sign in at [VTU remote access](${REMOTE_SIGN_IN_URL}) with your own VTU e-mail and password. Searching them from this chat needs the AI model, which is not available right now.`);
  }

  if (/\b(who is|chief librarian|deputy librarian|library team)\b/.test(text)) {
    const p = await run(writer, "findPerson", { query: userText }, () => findPerson(userText));
    if (p.results.length) return say(writer, `From the [library team page](${p.page}):\n\n${p.results.map((r) => `- ${r.text}`).join("\n")}`);
  }

  for (const [re, topic] of infoTopics) {
    if (re.test(text) && !/\b(find|search|book on|books on|books about)\b/.test(text)) {
      const info = await run(writer, "getLibraryInfo", { topic }, () => getLibraryInfo(topic));
      return say(writer, `${info.text}\n\n${info.links.map((l) => `[${l.label}](${l.href})`).join(" · ")}`);
    }
  }

  const q = topicOf(text);
  if (q.length >= 2) {
    const r = await run(writer, "searchSite", { query: q }, () => searchSite(q, 5));
    if (r.results.length) return say(writer, `Here is what I found on the library website for "${q}":\n\n${r.results.map((h) => `- [${h.title}](${h.href})`).join("\n")}`);
    if (/\b(book|books|author|isbn|journal|thesis|title)\b/.test(text) || r.results.length === 0) {
      const c = await run(writer, "searchCatalogue", { query: q }, () => searchCatalogue(q));
      return say(writer, `I found nothing on the website for "${q}". You can [search the library catalogue](${c.opacUrl}) or [ask a librarian](/ask-a-librarian).`);
    }
  }
  return say(writer, "I can check opening hours, point you to the catalogue and e-resources, and find pages on this website. What would you like to know?");
}
