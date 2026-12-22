import Link from "next/link";

export default function PublicNotFound() {
  return (
    <div className="mx-auto flex min-h-[50dvh] max-w-[76rem] flex-col items-start justify-center px-4 py-16 sm:px-6">
      <h1 className="font-display text-3xl font-bold text-ink md:text-4xl">We could not find that page</h1>
      <p className="mt-3 max-w-xl text-muted">The link may be old, or the page may have been hidden or removed. Try the menu above, or go back to the home page.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/" className="font-ui inline-flex min-h-11 items-center rounded-[4px] border border-rose bg-rose px-5 text-sm font-semibold text-on-rose hover:bg-rose-2">
          Library home page
        </Link>
        <Link href="/departments" className="font-ui inline-flex min-h-11 items-center rounded-[4px] border border-line-strong bg-surface px-5 text-sm font-semibold text-ink hover:bg-paper-2">
          Departments
        </Link>
      </div>
    </div>
  );
}
