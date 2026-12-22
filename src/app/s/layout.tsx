import Image from "next/image";

export const metadata = { title: "Submit your work", robots: { index: false, follow: false } };

/** Student pages: no account, no site menu. A small indigo band with the logo, then one narrow column made for phones. */
export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="band">
        <div className="container-x flex items-center gap-3 py-3">
          <Image src="/img/logo.webp" alt="" width={40} height={39} priority />
          <span className="font-display leading-tight">
            <span className="block text-lg font-bold">MSRIT Library</span>
            <span className="font-ui block text-xs text-[var(--band-muted)]">Submit your work</span>
          </span>
        </div>
      </header>
      <main id="main" className="container-x flex-1 py-6 sm:py-10">
        <div className="mx-auto w-full max-w-xl space-y-5">{children}</div>
      </main>
      <footer className="font-ui px-4 pb-6 text-center text-xs text-muted">MSRIT Library, Ramaiah Institute of Technology</footer>
    </div>
  );
}
