import Link from "next/link";
import clsx from "clsx";

export function SiteTabs({ current }: { current: "settings" | "home" | "news" }) {
  const tabs = [
    { id: "settings", href: "/dashboard/site", label: "Site settings" },
    { id: "home", href: "/dashboard/site/home", label: "Home page" },
    { id: "news", href: "/dashboard/site/news", label: "News and events" },
  ] as const;
  return (
    <nav aria-label="Site" className="mb-6 flex gap-1 border-b border-line">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={current === t.id ? "page" : undefined}
          className={clsx("font-ui inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-semibold", current === t.id ? "border-rose text-ink" : "border-transparent text-muted hover:text-ink")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
