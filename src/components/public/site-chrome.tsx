import Link from "next/link";
import type { ReactNode } from "react";
import { Mail } from "lucide-react";
import { safeHref } from "@/lib/cms/links";
import { mediaUrl } from "@/lib/cms/render-ctx";
import { activeNews, departmentMenu, getHomeConfig, getSiteSettings, siteMenu } from "@/lib/cms/data";
import { external, identity, photos } from "@/content/home-data";
import { DropdownMenu, MegaNav, MobileNav, type MenuItem } from "./nav-menus";
import { buildNavEntries } from "./nav-data";
import { SmartLink } from "./smart-link";
import "./public-site.css";

export const LOGIN_CHOICES: MenuItem[] = [
  { label: "Librarian", href: "/login?as=librarian", note: "Edit the website and manage the library" },
  { label: "HOD", href: "/login?as=hod", note: "Department pages, staff and requests" },
  { label: "Staff", href: "/login?as=staff", note: "Study material and submission requests" },
  { label: "Student submission", href: "/login?as=student", note: "Submit your work with your USN" },
];

const year = () => new Date().getFullYear();

/** The catalogue home page, derived from the search address of the settings. */
export const opacHome = (searchUrl: string) => safeHref(searchUrl)?.replace(/\/cgi-bin\/.*$/, "/") ?? null;

async function getAlerts() {
  const news = await activeNews(4);
  if (news.length) return news.map((n) => ({ key: n.id, title: n.title, body: n.body, href: n.href }));
  return (await getHomeConfig()).highlights.map((h) => ({ key: h.title, title: h.title, body: h.body, href: h.href }));
}

/**
 * The public frame: skip link, orange announcement bar, indigo logo band with the Login and Catalogue controls, plum menu
 * bar with dropdown panels (from the `site.nav` setting, or the published pages when that is empty), and the footer.
 * Everything comes from the database (site settings, news and published pages) except the few fixed links in the footer.
 */
export async function SiteChrome({ children }: { children: ReactNode }) {
  const [site, pages, depts, alerts] = await Promise.all([getSiteSettings(), siteMenu(), departmentMenu(), getAlerts()]);
  const contact = site["site.contact"];
  const hours = site["site.hours"];
  const crest = site["site.logoMediaId"] ? mediaUrl(site["site.logoMediaId"]) : photos.crest;
  const wordmark = site["site.logoMediaId"] ? mediaUrl(site["site.logoMediaId"]) : photos.wordmarkLight;
  const opac = opacHome(site["site.opacSearchUrl"]);
  const remote = safeHref(site["site.remoteAccessUrl"]);
  const topLinks = site["site.topLinks"].filter((l) => safeHref(l.href));

  const entries = buildNavEntries({
    nav: site["site.nav"],
    pages: pages.map((p) => ({ title: p.title, href: p.href })),
    menuLinks: site["site.menuLinks"],
    departments: depts.map((d) => ({ name: d.name, href: d.href })),
    quickLinks: topLinks,
  });
  const mobileExtra: MenuItem[] = [
    ...(opac ? [{ label: "Library catalogue", href: opac, external: true }] : []),
  ];

  const customLinks = site["site.footer"].links.filter((l) => safeHref(l.href));
  const baseLinks = [
    ...(customLinks.length
      ? customLinks
      : [
          ...(opac ? [{ label: "Library catalogue", href: opac }] : []),
          ...(remote ? [{ label: "Remote access", href: remote }] : []),
          { label: "Question papers", href: external.questionPapers },
          { label: "Library handbook", href: external.handbook },
        ]),
  ];
  const footerLinks = baseLinks.some((l) => /(^|\/\/|\.)msrit\.edu(\/|$)/i.test(l.href)) ? baseLinks : [...baseLinks, { label: site["site.institute"], href: external.msrit }];
  const social = site["site.social"].filter((l) => safeHref(l.href));

  return (
    <div className="ml-site">
      <a href="#main" className="ml-skip">
        Skip to the main content
      </a>

      <aside className="ml-alert" aria-label="Library announcements">
        <ul className="ml-wrap ml-alert-list">
          {alerts.map((a) => (
            <li key={a.key}>
              {a.href && safeHref(a.href) ? (
                <SmartLink href={a.href}>
                  <strong>{a.title}</strong>
                  {a.body && <span>{a.body}</span>}
                </SmartLink>
              ) : (
                <div className="ml-alert-static">
                  <strong>{a.title}</strong>
                  {a.body && <span>{a.body}</span>}
                </div>
              )}
            </li>
          ))}
        </ul>
      </aside>

      <header className="ml-band">
        <div className="ml-wrap ml-band-in">
          <Link href="/" className="ml-brand" aria-label={`${site["site.name"]}, ${site["site.institute"]}: home page`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={crest} alt="" width={64} height={62} />
            <span className="ml-brand-text">
              <span className="ml-brand-name">{site["site.name"]}</span>
              <span className="ml-brand-inst">
                {identity.descriptor}, {site["site.institute"]}
              </span>
            </span>
          </Link>
          <div className="ml-band-right">
            {contact.email && (
              <a className="ml-band-mail" href={`mailto:${contact.email}`}>
                <Mail aria-hidden className="size-[18px]" />
                <span>{contact.email}</span>
              </a>
            )}
            {opac && (
              <a href={opac} target="_blank" rel="noopener noreferrer" className="ml-btn-solid ml-hide-xs">
                Catalogue<span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
            <DropdownMenu label="Login" items={LOGIN_CHOICES} />
            <div className="ml-mobile-only">
              <MobileNav entries={entries} extra={mobileExtra} />
            </div>
          </div>
        </div>
      </header>

      <nav aria-label="Main" className="ml-nav">
        <MegaNav entries={entries} />
      </nav>

      <main id="main" tabIndex={-1} className="ml-main">
        {children}
      </main>

      <footer className="ml-footer">
        <div className="ml-wrap ml-footer-grid">
          <div className="ml-foot-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={wordmark} alt={`${site["site.name"]}, ${site["site.institute"]}`} width={240} height={81} />
            {site["site.tagline"] && <p>{site["site.tagline"]}</p>}
          </div>
          <div>
            <h2>Address</h2>
            <address>
              {contact.address.map((l) => (
                <span key={l}>{l}</span>
              ))}
            </address>
            {contact.email && (
              <p>
                <a href={`mailto:${contact.email}`}>{contact.email}</a>
              </p>
            )}
            {contact.phone && (
              <p>
                <a href={`tel:${contact.phone.replace(/[^0-9+]/g, "")}`}>{contact.phone}</a>
              </p>
            )}
          </div>
          <div>
            <h2>Hours</h2>
            <dl className="ml-foot-hours">
              {hours.map((h) => (
                <div key={h.days}>
                  <dt>{h.days}</dt>
                  <dd>{h.time}</dd>
                </div>
              ))}
            </dl>
            <p className="ml-foot-small">Longer hours during examinations.</p>
          </div>
          <div>
            <h2>Links</h2>
            <ul className="ml-foot-links">
              {footerLinks.map((l) => (
                <li key={l.href + l.label}>
                  <SmartLink href={l.href}>{l.label}</SmartLink>
                </li>
              ))}
            </ul>
            {social.length > 0 && (
              <ul className="ml-foot-links ml-foot-social">
                {social.map((l) => (
                  <li key={l.href + l.label}>
                    <SmartLink href={l.href} newTab>
                      {l.label}
                    </SmartLink>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="ml-foot-base">
          <div className="ml-wrap ml-foot-base-in">
            <p>
              &copy; {year()} {site["site.name"]},{" "}
              <a href={external.msrit} target="_blank" rel="noopener noreferrer">
                {site["site.institute"]}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              , {identity.city}.
            </p>
            {site["site.footer"].text && <p>{site["site.footer"].text}</p>}
          </div>
        </div>
      </footer>
    </div>
  );
}
