import type { Metadata } from "next";
import { safeNext } from "@/lib/site-gate";

export const metadata: Metadata = { title: "Access code | MSRIT Library", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#201e3e] p-4">
      <form
        method="post"
        action="/api/access"
        className="w-full max-w-sm rounded-[6px] bg-white p-6 shadow-sm"
      >
        <h1 className="font-display text-2xl text-[#201e3e]">MSRIT Library</h1>
        <p className="mt-1 text-sm text-neutral-600">This preview site is private. Enter the access code you were given.</p>
        <input type="hidden" name="next" value={next} />
        <label htmlFor="code" className="mt-5 block text-sm font-medium text-neutral-800">Access code</label>
        <input
          id="code"
          name="code"
          type="password"
          required
          autoFocus
          autoComplete="off"
          className="mt-1 h-11 w-full rounded-[4px] border border-neutral-400 px-3 text-base focus:outline-2 focus:outline-offset-2 focus:outline-[#201e3e]"
        />
        {sp.error === "bad" && <p role="alert" className="mt-2 text-sm text-red-700">That code is not right. Check it and try again.</p>}
        {sp.error === "wait" && <p role="alert" className="mt-2 text-sm text-red-700">Too many tries. Please wait a few minutes.</p>}
        <button type="submit" className="mt-4 h-11 w-full rounded-[4px] bg-[#201e3e] font-medium text-white hover:bg-[#2f2c5a]">
          Continue
        </button>
      </form>
    </main>
  );
}
