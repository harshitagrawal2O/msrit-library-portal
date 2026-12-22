import Image from "next/image";
import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="band">
        <div className="container-x flex items-center gap-3 py-3">
          <Link href="/" className="flex items-center gap-3">
            <Image src="/img/logo.webp" alt="" width={40} height={39} priority />
            <span className="font-display text-lg font-bold leading-tight">MSRIT Library</span>
          </Link>
        </div>
      </header>
      <main id="main" className="container-x flex flex-1 items-start justify-center py-10">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
