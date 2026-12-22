/**
 * Workstream A sample content: a real-looking, published library website so the site is not empty on first run.
 * The home page; one published home page for each seeded department
 * (CSE, ISE, AIML) owned by that department's HOD; three news items; menu, footer and top links.
 * The general pages (about, team, services, rules, contact and the rest of the old website) come from scripts/seed-library-content.ts.
 * Idempotent: a page that is already published is left alone (so librarian edits are never overwritten),
 * settings are only written when they have never been set, news is matched by title.
 * Called by scripts/seed.ts as the default export.
 */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import sharp from "sharp";
import { getDb, schema } from "../src/db";
import { sectionSchemas, type SectionType } from "../src/lib/cms/sections";
import { setSetting, type SettingKey } from "../src/lib/settings";
import { dirs, storeBuffer } from "../src/lib/storage";

type Spec = { type: SectionType; data: Record<string, unknown>; hidden?: boolean };

const OPAC_HOME = "http://103.16.200.73/";
const QP = "https://msrit-question-papers.vercel.app/";

const RESOURCES = [
  ["National Digital Library", "A virtual repository of learning resources with textbooks, articles, videos, audiobooks, lectures and simulations.", "https://ndl.iitkgp.ac.in/", "database"],
  ["Shodhganga", "INFLIBNET's open-access repository of Ph.D. theses and dissertations submitted by Indian researchers.", "https://shodhganga.inflibnet.ac.in/handle/10603/448987?subject_page=1", "book"],
  ["NPTEL course materials", "The world's largest online repository of courses in engineering, basic sciences and selected humanities.", "https://nptel.ac.in/courses", "video"],
  ["DOAJ", "Directory of Open Access Journals, a community-curated index of quality open-access journals worldwide.", "https://doaj.org/", "newspaper"],
  ["Khan Academy", "Short video lessons with supplementary practice exercises, free for everyone.", "https://www.khanacademy.org/", "graduation"],
  ["National Archives of India", "The premier repository of non-current records of the Government of India.", "https://nationalarchives.nic.in/", "library"],
] as const;

const QUICK_LINKS = [
  ["Library handbook", "https://heyzine.com/flip-book/6ab95353bc.html"],
  ["Membership form", "https://forms.gle/uZ9V3dzbQmbTq3u66"],
  ["Previous question papers", QP],
  ["Library login account", OPAC_HOME],
  ["Shodhganga@MSRIT", "https://shodhganga.inflibnet.ac.in/handle/10603/448987?subject_page=1"],
  ["NDLI", "https://ndl.iitkgp.ac.in/"],
  ["AICTE e-books", "https://ekumbh.aicte-india.org/allbook.php"],
  ["National Archives of India", "https://nationalarchives.nic.in/"],
  ["MSRIT news on YouTube", "https://www.youtube.com/c/ramaiahinstituteoftechnology"],
  ["Ramaiah Institute of Technology", "https://www.msrit.edu/"],
] as const;

async function main() {
  const db = await getDb();
  const [librarian] = await db.select().from(schema.users).where(eq(schema.users.email, "librarian@demo.test"));
  const actorId = librarian?.id ?? null;

  // ── media ──
  async function media(file: string, name: string, alt: string): Promise<string> {
    const buf = await readFile(path.join(process.cwd(), "public", "img", file));
    const meta = await sharp(buf).metadata();
    const [have] = await db
      .select()
      .from(schema.mediaFiles)
      .where(and(eq(schema.mediaFiles.originalName, name), eq(schema.mediaFiles.kind, "site"), isNull(schema.mediaFiles.deletedAt)));
    if (have) return have.id;
    const stored = await storeBuffer(dirs.siteMedia(), `seed-${randomUUID().slice(0, 8)}`, "webp", buf);
    const [row] = await db
      .insert(schema.mediaFiles)
      .values({
        originalName: name,
        storedPath: stored.storedPath,
        mimeType: "image/webp",
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        uploadedBy: actorId,
        kind: "site",
        width: meta.width ?? null,
        height: meta.height ?? null,
        alt,
        createdBy: actorId,
      })
      .returning();
    return row.id;
  }
  const hero = await media("site-hero.webp", "library-block-aerial.webp", "The library block at Ramaiah Institute of Technology seen from above");
  const building = await media("site-building.webp", "library-building.webp", "The library block at Ramaiah Institute of Technology, Bengaluru");
  const ev1 = await media("site-event-1.webp", "event-welcome.webp", "Library staff greeting a guest with a bouquet");
  const ev2 = await media("site-event-2.webp", "event-lamp.webp", "A guest lighting the ceremonial lamp at a library event");
  const ev3 = await media("site-event-3.webp", "event-commemoration.webp", "Library staff gathered around a framed portrait at a commemoration");

  // ── pages ──
  const sec = (s: Spec) => {
    const data = sectionSchemas[s.type].parse(s.data);
    return { id: randomUUID(), type: s.type, hidden: !!s.hidden, data };
  };

  async function publish(opts: { slug: string; title: string; departmentId?: string | null; order: number; inMenu?: boolean; by: string | null; sections: Spec[]; note: string }) {
    const departmentId = opts.departmentId ?? null;
    const where = and(eq(schema.pages.slug, opts.slug), departmentId ? eq(schema.pages.departmentId, departmentId) : isNull(schema.pages.departmentId));
    const [existing] = await db.select().from(schema.pages).where(where);
    if (existing?.publishedVersionId) return existing.id;
    const sections = opts.sections.map(sec);
    let pageId = existing?.id;
    if (!pageId) {
      const [p] = await db
        .insert(schema.pages)
        .values({ title: opts.title, slug: opts.slug, departmentId, menuOrder: opts.order, showInMenu: opts.inMenu ?? true, createdBy: opts.by })
        .returning();
      pageId = p.id;
    }
    await db.insert(schema.sections).values(sections.map((s, i) => ({ id: s.id, pageId: pageId!, type: s.type, order: i, data: s.data as never, hidden: s.hidden, createdBy: opts.by })));
    const [v] = await db
      .insert(schema.pageVersions)
      .values({ pageId, snapshot: { title: opts.title, sections }, publishedBy: opts.by, note: opts.note, createdBy: opts.by })
      .returning();
    await db.update(schema.pages).set({ status: "published", publishedVersionId: v.id }).where(eq(schema.pages.id, pageId));
    return pageId;
  }

  await publish({
    slug: "home",
    title: "Home",
    order: 0,
    inMenu: false,
    by: actorId,
    note: "First version, from the current library website",
    sections: [
      {
        type: "banner",
        data: {
          title: "A gateway of knowledge",
          text: "Search the catalogue, read journals from home, borrow from any of our six libraries, or ask a librarian.",
          mediaId: hero,
          alt: "",
          tone: "indigo",
          search: true,
          searchLabel: "Search the library catalogue",
          buttonLabel: "About the library",
          buttonHref: "/about-msrit-library",
        },
      },
      {
        type: "cards",
        data: {
          heading: "Find what you need",
          columns: "4",
          cards: [
            { title: "Search the catalogue", text: "Find books, journals and theses across all six libraries.", href: OPAC_HOME, icon: "search" },
            { title: "Remote access", text: "Use VTU Consortium e-journals and e-books from anywhere.", href: "https://access.vtuconsortium.com/msrit", icon: "globe" },
            { title: "Previous question papers", text: "Past MSRIT semester exam papers, available around the clock.", href: QP, icon: "file" },
            { title: "Course packs", text: "Study material shared by your teachers, subject by subject.", href: "/course-packs", icon: "layers" },
          ],
        },
      },
      {
        type: "text",
        data: {
          heading: "About the library",
          body: "The library began its existence in 1962. With its modern collection, knowledge resources and innovative information services, it fills an essential role for students, faculty and the surrounding community.\n\nIt is a centrally air-conditioned, fully automated library with a carpet area of 1,762 square metres. It holds knowledge resources mainly in engineering, technology, management and allied subjects, spread over **six libraries** that the Main Library looks after.",
        },
      },
      { type: "button", data: { label: "Read more about the library", href: "/about-msrit-library", variant: "secondary" } },
      { type: "notices", data: { heading: "News and events", source: "news", limit: 6 } },
      {
        type: "gallery",
        data: {
          heading: "Around the library",
          columns: "3",
          images: [
            { mediaId: ev1, alt: "Library staff greeting a guest with a bouquet", caption: "" },
            { mediaId: ev2, alt: "A guest lighting the ceremonial lamp at a library event", caption: "" },
            { mediaId: ev3, alt: "Library staff gathered around a framed portrait at a commemoration", caption: "" },
          ],
        },
      },
      {
        type: "cards",
        data: {
          heading: "Resources to follow",
          intro: "Free and open resources the library recommends.",
          columns: "3",
          cards: RESOURCES.map(([title, text, href, icon]) => ({ title, text, href, icon })),
        },
      },
      { type: "links", data: { heading: "Quick links", columns: "2", links: QUICK_LINKS.map(([label, href]) => ({ label, href })) } },
    ],
  });

  // ── department pages, owned by each department's HOD ──
  const DEPT_PAGES: Record<string, { name: string; email: string }> = {
    CSE: { name: "Computer Science and Engineering", email: "hod.cse@demo.test" },
    ISE: { name: "Information Science and Engineering", email: "hod.ise@demo.test" },
    AIML: { name: "Artificial Intelligence and Machine Learning", email: "hod.aiml@demo.test" },
  };
  for (const [code, info] of Object.entries(DEPT_PAGES)) {
    const [dept] = await db.select().from(schema.departments).where(eq(schema.departments.code, code));
    if (!dept) continue;
    const [hod] = await db.select().from(schema.users).where(eq(schema.users.email, info.email));
    const by = hod?.id ?? actorId;
    await publish({
      slug: "home",
      title: `Department of ${info.name}`,
      departmentId: dept.id,
      order: 0,
      inMenu: false,
      by,
      note: "First version",
      sections: [
        { type: "banner", data: { title: `Department of ${info.name}`, text: "Library resources for students and faculty of the department.", tone: "plum" } },
        {
          type: "text",
          data: {
            heading: "Welcome",
            body: `This is the library page of the Department of ${info.name}. The head of the department keeps the syllabus, question papers and notices here.\n\nCourse packs for the subjects of the department are shared by the teachers who handle them. Ask your teacher if a subject you need is missing.`,
          },
        },
        {
          type: "links",
          data: {
            heading: "Quick links",
            columns: "2",
            links: [
              { label: "Course packs", href: "/course-packs", note: "Study material by subject and semester" },
              { label: "Previous question papers", href: QP, note: "Past semester papers" },
              { label: "Search the library catalogue", href: OPAC_HOME },
              { label: "All departments", href: "/departments" },
            ],
          },
        },
        { type: "contact", data: { heading: "Reach the library", useSite: true } },
      ],
    });
    if (code === "CSE") {
      await publish({
        slug: "syllabus",
        title: "Syllabus and Question Papers",
        departmentId: dept.id,
        order: 10,
        by,
        note: "First version",
        sections: [
          { type: "text", data: { body: "The current scheme syllabus and previous question papers of the department are listed here by semester. Files are added by the head of the department.\n\n- Check your semester and scheme before you download.\n- Question papers are for practice only." } },
          { type: "links", data: { heading: "Useful links", columns: "1", links: [{ label: "Previous question papers of all departments", href: QP }, { label: "Course packs", href: "/course-packs" }] } },
        ],
      });
    }
  }

  // ── settings, only the first time ──
  const first = async <K extends SettingKey>(key: K, value: never) => {
    const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
    if (!row) await setSetting(key, value, actorId ?? undefined);
  };
  await first("site.menuLinks", [
    { label: "Remote access", href: "https://access.vtuconsortium.com/msrit" },
    { label: "Course packs", href: "/course-packs" },
  ] as never);
  await first("site.topLinks", [
    { label: "Library handbook", href: "https://heyzine.com/flip-book/6ab95353bc.html" },
    { label: "Membership form", href: "https://forms.gle/uZ9V3dzbQmbTq3u66" },
    { label: "Question papers", href: QP },
  ] as never);
  // The public footer already prints the copyright line with the institute name, so the extra text line is empty.
  await first("site.footer", {
    text: "",
    links: [
      { label: "About the library", href: "/about-msrit-library" },
      { label: "Facilities and services", href: "/about-facilities-services" },
      { label: "Library team", href: "/about-library-team" },
      { label: "Contact us", href: "/contact-us" },
      { label: "Library catalogue", href: OPAC_HOME },
    ],
  } as never);
  // Databases seeded earlier hold the old duplicate line; clear it when it is still exactly the seeded text.
  const [footerRow] = await db.select().from(schema.settings).where(eq(schema.settings.key, "site.footer"));
  const oldFooter = footerRow?.value as { text?: string; links?: unknown[] } | undefined;
  if (oldFooter?.text === "Library and Information Centre, Ramaiah Institute of Technology.") await setSetting("site.footer", { ...oldFooter, text: "" } as never, actorId ?? undefined);
  await first("site.social", [
    { label: "YouTube", href: "https://www.youtube.com/c/ramaiahinstituteoftechnology" },
    { label: "msrit.edu", href: "https://www.msrit.edu/" },
  ] as never);

  // ── news ──
  const day = 24 * 3600 * 1000;
  const now = Date.now();
  const news = [
    { title: "Extended library hours during semester end examinations", body: "The library stays open from 8:00 AM to 11:00 PM, Monday to Friday, during SE examination days.", eventDate: new Date(now), expiresAt: new Date(now + 60 * day), href: "/about-facilities-services" },
    { title: "New arrivals: books and journals added this month", body: "Search the catalogue to see the latest titles in your subject.", eventDate: new Date(now - 5 * day), expiresAt: new Date(now + 45 * day), href: OPAC_HOME },
    { title: "Library orientation for first-year students", body: "Learn to use the catalogue, remote access and the course packs. Meet at the Apex Library.", eventDate: new Date(now + 7 * day), expiresAt: new Date(now + 21 * day), href: "" },
  ];
  for (const n of news) {
    const [have] = await db.select().from(schema.newsItems).where(and(eq(schema.newsItems.title, n.title), isNull(schema.newsItems.deletedAt)));
    if (!have) await db.insert(schema.newsItems).values({ ...n, href: n.href || null, createdBy: actorId });
  }

  console.log("Seeded the public site: home, department pages, news, menu and footer settings.");
}

export default main;
