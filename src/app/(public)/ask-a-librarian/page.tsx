import type { Metadata } from "next";
import { AskForm } from "@/components/public/ask-form";
import { PublishedPageView, pageMetadata } from "@/components/public/published-page";
import { getPublishedPage } from "@/lib/cms/data";

export async function generateMetadata(): Promise<Metadata> {
  const page = await getPublishedPage("ask-a-librarian");
  return page ? pageMetadata(page) : { title: "Ask a librarian" };
}

/** The editable page "ask-a-librarian" (its text comes from the website editor) followed by the question form. */
export default async function AskALibrarianPage() {
  const page = await getPublishedPage("ask-a-librarian");
  return (
    <>
      {page ? (
        <PublishedPageView page={page} />
      ) : (
        <div className="mx-auto w-full max-w-[76rem] px-4 py-8 md:px-6">
          <h1 className="font-display text-3xl font-bold text-ink">Ask a librarian</h1>
        </div>
      )}
      <section aria-labelledby="ask-form-h" className="mx-auto w-full max-w-[76rem] px-4 pb-14 pt-2 md:px-6">
        <div className="max-w-2xl rounded-[6px] border border-line bg-paper p-5 sm:p-6">
          <h2 id="ask-form-h" className="font-display mb-4 text-2xl font-bold text-ink">
            Send your question
          </h2>
          <AskForm />
        </div>
      </section>
    </>
  );
}
