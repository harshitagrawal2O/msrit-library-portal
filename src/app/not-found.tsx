import Link from "next/link";

export default function NotFound() {
  return (
    <main className="container-x flex min-h-[60dvh] flex-col items-center justify-center py-16 text-center">
      <p className="font-ui text-sm font-semibold text-rose">Error 404</p>
      <h1 className="font-display mt-2 text-3xl font-bold text-ink">We could not find that page</h1>
      <p className="mt-3 max-w-md text-muted">The link may be old, or the page may have been hidden or removed.</p>
      <Link href="/" className="font-ui mt-6 rounded-[4px] border border-rose bg-rose px-4 py-2 text-sm font-semibold text-on-rose">
        Go to the library home page
      </Link>
    </main>
  );
}
