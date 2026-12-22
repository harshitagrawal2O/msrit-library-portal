"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { ChevronDown, LogIn, Menu, X } from "lucide-react";

export type MenuItem = { label: string; href: string; note?: string; external?: boolean };
export type NavEntry = {
  label: string;
  href?: string;
  external?: boolean;
  groups?: { heading?: string; links: MenuItem[] }[];
};

function MenuLink({ item, className, onClick }: { item: MenuItem; className?: string; onClick?: () => void }) {
  return item.external ? (
    <a href={item.href} data-menu-link className={className} target="_blank" rel="noopener noreferrer" onClick={onClick}>
      {item.label}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : (
    <Link href={item.href} data-menu-link className={className} onClick={onClick}>
      {item.label}
    </Link>
  );
}

/** Close a menu when the page changes (the router gives no event, so this is keyed on the path). */
function useCloseOnNavigate(close: () => void) {
  const pathname = usePathname();
  const fn = useRef(close);
  fn.current = close;
  useEffect(() => {
    const t = setTimeout(() => fn.current(), 0);
    return () => clearTimeout(t);
  }, [pathname]);
}

/**
 * The Login control: Enter or Space opens it, arrow keys move between items, Escape closes it and returns focus to the
 * button, Tab out or a click elsewhere closes it, and it closes when the page changes.
 */
export function DropdownMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useCloseOnNavigate(() => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const links = () => Array.from(root.current?.querySelectorAll<HTMLAnchorElement>("[data-menu-link]") ?? []);
  const move = (dir: 1 | -1) => {
    const all = links();
    if (!all.length) return;
    const i = all.indexOf(document.activeElement as HTMLAnchorElement);
    all[(i + dir + all.length) % all.length].focus();
  };

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          setOpen(false);
          button.current?.focus();
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          if (!open) {
            setOpen(true);
            setTimeout(() => links()[0]?.focus(), 0);
          } else move(1);
        } else if (e.key === "ArrowUp" && open) {
          e.preventDefault();
          move(-1);
        }
      }}
      onBlur={(e) => {
        if (open && !root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button ref={button} type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)} className="ml-btn-outline">
        <LogIn aria-hidden className="size-4" />
        {label}
        <ChevronDown aria-hidden className={clsx("size-4 transition-transform", open && "rotate-180")} />
      </button>
      <ul id={panelId} hidden={!open} className="ml-login-panel">
        {items.map((it) => (
          <li key={it.href + it.label}>
            <Link href={it.href} data-menu-link className="block px-4 py-2.5 hover:bg-paper-2 focus-visible:bg-paper-2">
              <span className="font-ui block text-sm font-semibold text-ink">{it.label}</span>
              {it.note && <span className="block text-sm text-muted">{it.note}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The menu bar on wide screens. An entry with groups opens a panel with one column per group, on hover and on click, and
 * from the keyboard (Enter, Space or Arrow Down on the button; Escape closes). The panel is kept inside the page width.
 */
export function MegaNav({ entries, trailing }: { entries: NavEntry[]; trailing?: ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const panels = useRef<(HTMLDivElement | null)[]>([]);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const lastPointer = useRef<string>("");
  const baseId = useId();
  useCloseOnNavigate(() => setOpen(null));

  useLayoutEffect(() => {
    if (open === null) return;
    const w = wrap.current;
    const li = items.current[open];
    const panel = panels.current[open];
    if (!w || !li || !panel) return;
    const cs = getComputedStyle(w);
    const min = parseFloat(cs.paddingLeft) || 0;
    const max = w.clientWidth - (parseFloat(cs.paddingRight) || 0) - panel.offsetWidth;
    panel.style.left = `${Math.max(min, Math.min(li.offsetLeft, max))}px`;
  }, [open]);

  const focusables = (i: number) => Array.from(panels.current[i]?.querySelectorAll<HTMLAnchorElement>("[data-menu-link]") ?? []);

  return (
    <div ref={wrap} className="ml-wrap ml-nav-in">
      <ul className="ml-nav-list">
        {entries.map((e, i) => {
          const panelId = `${baseId}-p${i}`;
          if (!e.groups) {
            return (
              <li key={e.label + i} className="ml-nav-item">
                {e.href && <MenuLink item={{ label: e.label, href: e.href, external: e.external }} className="ml-nav-link" />}
              </li>
            );
          }
          const isOpen = open === i;
          return (
            <li
              key={e.label + i}
              ref={(el) => {
                items.current[i] = el;
              }}
              className="ml-nav-item"
              onPointerEnter={(ev) => ev.pointerType === "mouse" && setOpen(i)}
              onPointerLeave={(ev) => ev.pointerType === "mouse" && setOpen((o) => (o === i ? null : o))}
              onKeyDown={(ev) => {
                if (ev.key === "Escape" && isOpen) {
                  ev.preventDefault();
                  setOpen(null);
                  buttons.current[i]?.focus();
                } else if (ev.key === "ArrowDown") {
                  ev.preventDefault();
                  if (!isOpen) {
                    setOpen(i);
                    setTimeout(() => focusables(i)[0]?.focus(), 0);
                  } else {
                    const all = focusables(i);
                    const at = all.indexOf(document.activeElement as HTMLAnchorElement);
                    all[(at + 1) % all.length]?.focus();
                  }
                } else if (ev.key === "ArrowUp" && isOpen) {
                  ev.preventDefault();
                  const all = focusables(i);
                  const at = all.indexOf(document.activeElement as HTMLAnchorElement);
                  all[(at - 1 + all.length) % all.length]?.focus();
                }
              }}
              onBlur={(ev) => {
                if (isOpen && !ev.currentTarget.contains(ev.relatedTarget as Node | null)) setOpen(null);
              }}
            >
              <button
                ref={(el) => {
                  buttons.current[i] = el;
                }}
                type="button"
                className="ml-nav-link"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onPointerDown={(ev) => {
                  lastPointer.current = ev.pointerType;
                }}
                onClick={(ev) => {
                  // A mouse click on a menu that hover has already opened keeps it open; touch and keyboard toggle.
                  if (ev.detail > 0 && lastPointer.current === "mouse") setOpen(i);
                  else setOpen(isOpen ? null : i);
                }}
              >
                {e.label}
                <ChevronDown aria-hidden className={clsx("ml-chev", isOpen && "rotate-180")} />
              </button>
              <div
                id={panelId}
                hidden={!isOpen}
                ref={(el) => {
                  panels.current[i] = el;
                }}
                className="ml-mega"
                style={{ ["--cols" as string]: e.groups.length === 1 && e.groups[0].links.length > 8 ? 2 : Math.min(e.groups.length, 3) }}
              >
                <div className="ml-mega-cols">
                  {e.groups.map((g, gi) => (
                    <div key={gi} className={clsx("ml-mega-col", e.groups!.length === 1 && g.links.length > 8 && "ml-mega-col-many")}>
                      {g.heading && <p className="ml-mega-head">{g.heading}</p>}
                      <ul>
                        {g.links.map((l) => (
                          <li key={l.href + l.label}>
                            <MenuLink item={l} className="ml-mega-link" onClick={() => setOpen(null)} />
                            {l.note && <span className="ml-mega-note">{l.note}</span>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                {e.href && (
                  <p className="ml-mega-all">
                    <MenuLink item={{ label: `All of ${e.label}`, href: e.href, external: e.external }} onClick={() => setOpen(null)} />
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {trailing}
    </div>
  );
}

/** Menu button and panel for phones and tablets. The Login control stays in the header bar, so it is not repeated here. */
export function MobileNav({ entries, extra }: { entries: NavEntry[]; extra: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const btn = useRef<HTMLButtonElement>(null);
  useCloseOnNavigate(() => setOpen(false));
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          setOpen(false);
          btn.current?.focus();
        }
      }}
    >
      <button ref={btn} type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)} className="ml-btn-outline">
        {open ? <X aria-hidden className="size-4" /> : <Menu aria-hidden className="size-4" />}
        Menu
      </button>
      <nav id={panelId} aria-label="Main" hidden={!open} className="ml-mobile-panel">
        <ul className="ml-wrap">
          {entries.map((e, i) => (
            <li key={e.label + i}>
              {e.groups ? (
                <details className="ml-m-details">
                  <summary className="ml-m-top">
                    {e.label}
                    <ChevronDown aria-hidden className="ml-chev" />
                  </summary>
                  <div className="ml-m-sub">
                    {e.groups.map((g, gi) => (
                      <div key={gi}>
                        {g.heading && <p className="ml-m-head">{g.heading}</p>}
                        <ul>
                          {g.links.map((l) => (
                            <li key={l.href + l.label}>
                              <MenuLink item={l} className="ml-m-link" />
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                    {e.href && <MenuLink item={{ label: `All of ${e.label}`, href: e.href, external: e.external }} className="ml-m-link ml-m-all" />}
                  </div>
                </details>
              ) : (
                e.href && <MenuLink item={{ label: e.label, href: e.href, external: e.external }} className="ml-m-top" />
              )}
            </li>
          ))}
          {extra.length > 0 && (
            <li className="ml-m-extra">
              <ul>
                {extra.map((l) => (
                  <li key={l.href + l.label}>
                    <MenuLink item={l} className="ml-m-link" />
                  </li>
                ))}
              </ul>
            </li>
          )}
        </ul>
      </nav>
    </div>
  );
}
