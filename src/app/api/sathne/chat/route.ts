import { createAgentUIStream, createUIMessageStream, createUIMessageStreamResponse, type UIMessage } from "ai";
import { MODEL_ATTEMPTS, chatKey, createSathne } from "@/lib/sathne/agent";
import { CREDENTIAL_REPLY, looksLikeCredential } from "@/lib/sathne/credentials";
import { runFallback } from "@/lib/sathne/fallback";
import type { PageContext } from "@/lib/sathne/types";
import { clientKey, take } from "@/lib/rate-limit";
import { sameOrigin } from "@/lib/request-meta";
import { getVtuSession } from "@/lib/vtu/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Abuse limits.
const MAX_BODY = 60_000; // bytes of JSON
const MAX_MESSAGES = 24; // history turns kept (older ones are dropped)
const MAX_TEXT = 1_000; // characters of one user message
const TURNS_PER_WINDOW = 30; // chat turns per client per 10 minutes

const fail = (status: number, error: string, headers?: Record<string, string>) => Response.json({ error }, { status, headers });

const textOf = (m: UIMessage) => m.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim();

function lastUserText(messages: UIMessage[]) {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "user") return textOf(messages[i]);
  return "";
}

function detectLang(text: string): string | undefined {
  const kn = (text.match(/[ಀ-೿]/g) ?? []).length;
  const hi = (text.match(/[ऀ-ॿ]/g) ?? []).length;
  if (!kn && !hi) return undefined;
  return kn >= hi ? "Kannada (Kannada script)" : "Hindi (Devanagari script)";
}

/** Cheap warm-up: the widget pings this when opened. */
export async function OPTIONS() {
  return new Response(null, { status: 204 });
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Request refused.");
  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail(413, "That conversation is too long. Start a new chat.");

  let messages: UIMessage[];
  let page: PageContext | undefined;
  try {
    const body = JSON.parse(raw) as { messages?: UIMessage[]; pageContext?: Partial<PageContext> };
    messages = Array.isArray(body.messages) ? body.messages : [];
    const pc = body.pageContext;
    if (pc && typeof pc.path === "string" && pc.path.startsWith("/") && pc.path.length <= 200) {
      page = { path: pc.path.replace(/\s/g, ""), title: String(pc.title ?? "").replace(/\s+/g, " ").slice(0, 120) };
    }
  } catch {
    return fail(400, "Bad request.");
  }
  if (messages.length === 0 || messages.some((m) => !m || (m.role !== "user" && m.role !== "assistant") || !Array.isArray(m.parts))) return fail(400, "Bad request.");
  messages = messages.slice(-MAX_MESSAGES);
  const latest = lastUserText(messages);
  if (latest.length > MAX_TEXT) return fail(400, `Please keep each message under ${MAX_TEXT} characters.`);

  const key = clientKey(req.headers);
  const lim = take(`sathne-chat:${key}`, TURNS_PER_WINDOW, 10 * 60_000);
  if (!lim.ok) return fail(429, "You are sending messages quickly. Please wait a few minutes.", { "retry-after": String(lim.retryAfter) });

  // A message that looks like a password or key never reaches the model, the logs or a tool.
  if (latest && looksLikeCredential(latest)) {
    return createUIMessageStreamResponse({
      stream: createUIMessageStream({
        execute: ({ writer }) => {
          writer.write({ type: "text-start", id: "cred" });
          writer.write({ type: "text-delta", id: "cred", delta: CREDENTIAL_REPLY });
          writer.write({ type: "text-end", id: "cred" });
        },
      }),
    });
  }

  const vtu = await getVtuSession();
  const ctx = { clientKey: key, page, lang: detectLang(latest), vtu: vtu?.cookies ?? null };
  const apiKey = await chatKey();

  const stream = createUIMessageStream({
    onError: () => "Sathne could not answer just now. Please try again, or write to the librarians.",
    execute: async ({ writer }) => {
      if (apiKey) {
        // Failures BEFORE any output are retried (next model) and then replaced by the built-in answer.
        // Once text is streaming it is never restarted.
        for (let attempt = 1; attempt <= MODEL_ATTEMPTS; attempt++) {
          try {
            const agent = await createSathne(ctx, apiKey, attempt - 1);
            const chunks = await createAgentUIStream({ agent, uiMessages: messages, abortSignal: req.signal });
            const buffered: Parameters<typeof writer.write>[0][] = [];
            let committed = false;
            let sawText = false;
            for await (const chunk of chunks) {
              if (committed) {
                if (chunk.type === "text-delta") sawText = true;
                if (chunk.type === "error" && !sawText) {
                  if (latest) await runFallback(writer, latest);
                  return;
                }
                writer.write(chunk);
                continue;
              }
              if (chunk.type === "error") throw new Error("model failed before output");
              buffered.push(chunk);
              if (chunk.type !== "start" && chunk.type !== "start-step") {
                committed = true;
                for (const b of buffered) writer.write(b);
              }
            }
            if (!committed) for (const b of buffered) writer.write(b);
            return;
          } catch (err) {
            if (req.signal.aborted) return;
            console.error(`Sathne model attempt ${attempt} failed:`, err instanceof Error ? err.message.slice(0, 160) : "error");
          }
        }
      }
      if (latest) await runFallback(writer, latest);
    },
  });
  return createUIMessageStreamResponse({ stream });
}
