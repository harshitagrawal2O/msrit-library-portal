/* eslint-disable @next/next/no-img-element */
import { Fragment, type ReactNode } from "react";
import { activeNews, getHomeConfig, getSiteSettings } from "@/lib/cms/data";
import { HERO_LEAD_AUTO, type HomeSectionId } from "@/lib/cms/home-config";
import { safeHref } from "@/lib/cms/links";
import { scheduleFromHours } from "@/lib/hours";
import { advisor, chiefLibrarian, external, hours as extraHours, identity, libraries, photos, team, testimonial, type IconName, type Person } from "@/content/home-data";
import { AskSathne } from "@/components/sathne/ask-button";
import { SmartLink } from "../smart-link";
import { opacHome } from "../site-chrome";
import { Icon } from "./icons";
import { OpenNow } from "./open-now";

const fmtDate = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(iso));

function PersonCard({ p, size }: { p: Person; size: "lead" | "small" }) {
  return (
    <figure className={`ml-person ml-person-${size}`}>
      <img src={p.photo} alt={`Portrait of ${p.name}`} width={150} height={200} loading="lazy" />
      <figcaption>
        <strong>{p.name}</strong>
        <span className="ml-person-role">{p.role}</span>
        {p.qualifications ? <span className="ml-person-q">{p.qualifications}</span> : null}
      </figcaption>
    </figure>
  );
}

/** The public home page. Opening hours, catalogue and remote-access addresses and the news come from the site settings and database; the hero, quick links, numbers, services, resources, Ask-Sathne call-out and section order come from `site.home` (`lib/cms/home-config.ts`, edited under Site > Home page); the libraries, people and reader quote are fixed in `content/home-data.ts`. */
export async function HomePage() {
  const [site, news, home] = await Promise.all([getSiteSettings(), activeNews(6), getHomeConfig()]);
  const regular = site["site.hours"];
  const schedule = scheduleFromHours(regular) ?? extraHours.fallbackSchedule;
  const opacAction = safeHref(site["site.opacSearchUrl"]);
  const opac = opacHome(site["site.opacSearchUrl"]);
  const remote = safeHref(site["site.remoteAccessUrl"]);
  const quick: { title: string; body: string; href: string; icon: IconName }[] = [];
  for (const q of home.quickLinks) {
    const target = q.kind === "opac" ? opac : q.kind === "remote" ? remote : q.href;
    if (target) quick.push({ title: q.title, body: q.body, href: target, icon: q.icon });
  }
  const hourBlocks = [
    { title: "Library hours", note: "Regular days", rows: regular },
    { title: "Circulation counter", note: "Issue and return", rows: extraHours.circulation },
    { title: "Exam period", note: "During examinations", rows: extraHours.exam },
  ];

  const hero = (
    <section className="ml-hero" aria-labelledby="home-h1">
      <img className="ml-hero-img" src={home.hero.imageUrl} alt={home.hero.imageAlt} width={1280} height={720} fetchPriority="high" />
      <div className="ml-wrap ml-hero-in">
        <div className="ml-hero-panel">
          <h1 id="home-h1">{home.hero.heading || site["site.tagline"] || "A Gateway of Knowledge"}</h1>
          <p className="ml-hero-lead">{home.hero.lead || HERO_LEAD_AUTO(site["site.institute"], identity.founded)}</p>
          {opacAction && (
            <form className="ml-search" action={opacAction} method="get" role="search" target="_blank">
              <label htmlFor="home-q">Search the library catalogue</label>
              <div className="ml-search-row">
                <input id="home-q" name="q" type="search" placeholder="Title, author, subject or ISBN" autoComplete="off" />
                <button type="submit">
                  <Icon name="book" size={18} />
                  <span>Search</span>
                  <span className="sr-only"> (opens the catalogue in a new tab)</span>
                </button>
              </div>
            </form>
          )}
          {home.hero.ctas.length > 0 && (
            <p className="ml-hero-ctas">
              {home.hero.ctas.map((c) => (
                <SmartLink key={c.label} href={c.href} className="ml-btn">
                  {c.label}
                </SmartLink>
              ))}
            </p>
          )}
          <p className="ml-open">
            <span className="ml-open-dot" aria-hidden="true" />
            <OpenNow schedule={schedule} />
          </p>
        </div>
      </div>
    </section>
  );
  const blocks: Record<HomeSectionId, ReactNode> = {
    quick: (
        <section className="ml-wrap ml-quick" aria-label="Quick actions">
          <ul>
            {quick.map((q) => (
              <li key={q.title}>
                <SmartLink href={q.href}>
                  <span className="ml-quick-icon">
                    <Icon name={q.icon} size={26} />
                  </span>
                  <span className="ml-quick-title">{q.title}</span>
                  <span className="ml-quick-body">{q.body}</span>
                </SmartLink>
              </li>
            ))}
          </ul>
        </section>
    ),
    hours: (
        <section className="ml-section" aria-labelledby="home-hours-h">
          <div className="ml-wrap ml-hours-grid">
            <div className="ml-hours-photo">
              <img src={photos.building} alt="The library building on the MSRIT campus" width={1600} height={1071} loading="lazy" />
            </div>
            <div>
              <h2 id="home-hours-h" className="ml-title">
                Opening hours
              </h2>
              <p className="ml-hours-now">
                Right now: <OpenNow schedule={schedule} />
              </p>
              <div className="ml-hours-cols">
                {hourBlocks.map((b) => (
                  <div className="ml-hours-block" key={b.title}>
                    <h3>{b.title}</h3>
                    <p className="ml-hours-note">{b.note}</p>
                    <dl>
                      {b.rows.map((r) => (
                        <div key={r.days}>
                          <dt>{r.days}</dt>
                          <dd>{r.time}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
    ),
    news: news.length > 0 ? (
          <section className="ml-section" aria-labelledby="home-news-h">
            <div className="ml-wrap">
              <h2 id="home-news-h" className="ml-title">
                News and events
              </h2>
              <ul className="ml-news-grid">
                {news.map((n) => {
                  const inner = (
                    <>
                      <span className="ml-news-date">{fmtDate(n.eventDate)}</span>
                      <h3>{n.title}</h3>
                      {n.body && <p>{n.body}</p>}
                    </>
                  );
                  return (
                    <li key={n.id}>
                      {safeHref(n.href) ? (
                        <SmartLink href={n.href} className="ml-news-card">
                          {inner}
                        </SmartLink>
                      ) : (
                        <div className="ml-news-card">{inner}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
    ) : null,
    libraries: (
        <section className="ml-section" aria-labelledby="home-libs-h">
          <div className="ml-wrap">
            <h2 id="home-libs-h" className="ml-title">
              Our six libraries
            </h2>
            <ul className="ml-libs-grid">
              {libraries.map((l) => (
                <li key={l.name} className="ml-lib">
                  <div>
                    <h3>{l.name}</h3>
                    <p className="ml-lib-loc">{l.location}</p>
                  </div>
                  <p className="ml-lib-disc">{l.disciplines}</p>
                  <dl className="ml-lib-facts">
                    <div>
                      <dt>Seats</dt>
                      <dd>{l.seats}</dd>
                    </div>
                    <div>
                      <dt>Systems</dt>
                      <dd>{l.systems}</dd>
                    </div>
                    <div>
                      <dt>Area</dt>
                      <dd>{l.area} m²</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          </div>
        </section>
    ),
    stats: (
        <section className="ml-stats" aria-label="The library in numbers">
          <div className="ml-wrap">
            <ul>
              {home.stats.map((s) => (
                <li key={s.label}>
                  <span className="ml-stat-v">{s.value}</span>
                  <span className="ml-stat-l">{s.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
    ),
    services: (
        <section className="ml-section" aria-labelledby="home-serv-h">
          <div className="ml-wrap">
            <h2 id="home-serv-h" className="ml-title">
              Services and best practices
            </h2>
            <ul className="ml-serv-grid">
              {home.services.map((s) => (
                <li key={s.title}>
                  <SmartLink href={s.href}>
                    <span className="ml-serv-icon">
                      <Icon name={s.icon} size={20} />
                    </span>
                    <span className="ml-serv-text">
                      <span>{s.title}</span>
                      {s.note ? <small>{s.note}</small> : null}
                    </span>
                  </SmartLink>
                </li>
              ))}
            </ul>
          </div>
        </section>
    ),
    resources: (
        <section className="ml-section ml-res" aria-labelledby="home-res-h">
          <div className="ml-wrap">
            <h2 id="home-res-h" className="ml-title">
              Resource highlights
            </h2>
            <ul className="ml-res-grid">
              {home.resources.map((r) => (
                <li key={r.title}>
                  <SmartLink href={r.href}>
                    <span className="ml-res-logo">
                      <img src={r.image} alt={`${r.title} logo`} loading="lazy" />
                    </span>
                    <span className="ml-res-title">{r.title}</span>
                    <span className="ml-res-body">{r.body}</span>
                  </SmartLink>
                </li>
              ))}
            </ul>
            <p className="ml-more">
              <SmartLink href="/resources">Browse the full Resource Finder (A to Z)</SmartLink>
            </p>
          </div>
        </section>
    ),
    people: (
        <section className="ml-section" aria-labelledby="home-people-h">
          <div className="ml-wrap">
            <h2 id="home-people-h" className="ml-title">
              Library people
            </h2>
            <div className="ml-leads">
              <PersonCard p={chiefLibrarian} size="lead" />
              <PersonCard p={advisor} size="lead" />
            </div>
            <ul className="ml-team">
              {team.map((p) => (
                <li key={p.name}>
                  <PersonCard p={p} size="small" />
                </li>
              ))}
            </ul>
            <p className="ml-more">
              <SmartLink href="/about-library-team">Meet the whole library team</SmartLink>
            </p>
          </div>
        </section>
    ),
    testimonial: (
        <section className="ml-testi" aria-labelledby="home-testi-h">
          <div className="ml-wrap">
            <h2 id="home-testi-h" className="ml-title ml-title-light">
              From a reader
            </h2>
            <figure>
              <span className="ml-qmark" aria-hidden="true">
                &ldquo;
              </span>
              <blockquote>{testimonial.quote}</blockquote>
              <figcaption>
                <strong>{testimonial.name}</strong>
                <span>{testimonial.role}</span>
              </figcaption>
            </figure>
          </div>
        </section>
    ),
    sathne: (
        <section className="ml-section" aria-labelledby="home-sathne-h">
          <div className="ml-wrap">
            <div className="ml-sathne">
              <div className="ml-sathne-copy">
                <h2 id="home-sathne-h" className="ml-title">
                  {home.sathne.heading}
                </h2>
                {home.sathne.body && <p>{home.sathne.body}</p>}
                <AskSathne className="ml-btn">
                  <Icon name="message" size={18} />
                  <span>{home.sathne.buttonLabel}</span>
                </AskSathne>
              </div>
              <div className="ml-sathne-asks">
                <h3>Try asking</h3>
                <ul>
                  {home.sathne.asks.map((q) => (
                    <li key={q}>
                      <AskSathne prompt={q}>{q}</AskSathne>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>
    ),
  };

  return (
    <div className="ml-home">
      {hero}
      {home.sections.filter((s) => s.visible).map((s) => (
        <Fragment key={s.id}>{blocks[s.id]}</Fragment>
      ))}
      <div className="ml-home-end" />
    </div>
  );
}
