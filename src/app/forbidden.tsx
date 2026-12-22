import Link from "next/link";

export const metadata = { title: "No access" };

export default function Forbidden() {
  return (
    <main className="container-x flex min-h-[60dvh] flex-col items-center justify-center py-16 text-center">
      <p className="font-ui text-sm font-semibold text-rose">Error 403</p>
      <h1 className="font-display mt-2 text-3xl font-bold text-ink">You do not have access to this page</h1>
      <p className="mt-3 max-w-md text-muted">Your account is not allowed to open this page. If you think it should be, ask the person who manages your account.</p>
      <Link href="/dashboard" className="font-ui mt-6 rounded-[4px] border border-rose bg-rose px-4 py-2 text-sm font-semibold text-on-rose">
        Back to my dashboard
      </Link>
    </main>
  );
}
