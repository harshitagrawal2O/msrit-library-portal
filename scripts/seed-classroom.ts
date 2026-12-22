/**
 * Classroom demo data: one open and one closed submission request for Dr. Asha Rao (with enrolled USNs and a few small
 * generated submissions) and one open request for Prof. Mohan Kumar, so the dashboards are not empty.
 * Idempotent: a request whose code already exists is left alone. Called by scripts/seed.ts; refuses to run in production.
 */
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { getDb, schema } from "../src/db";
import { commitSubmission } from "../src/lib/classroom/commit";
import { getRequestById } from "../src/lib/classroom/queries";
import { dirs, EXT_MIME, storeBuffer } from "../src/lib/storage";
import { currentAcademicYear } from "../src/lib/settings";

/** A valid one-page PDF with a line of text. */
function minimalPdf(text: string): Buffer {
  const safe = text.replace(/[()\\]/g, "");
  const stream = `BT /F1 14 Tf 20 100 Td (${safe}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

async function png(r: number, g: number, b: number): Promise<Buffer> {
  return sharp({ create: { width: 240, height: 160, channels: 3, background: { r, g, b } } }).png().toBuffer();
}

const usnRange = (prefix: string, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${String(from + i).padStart(3, "0")}`);
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);

export default async function seedClassroom() {
  if (process.env.NODE_ENV === "production") return;
  const db = await getDb();
  const year = await currentAcademicYear();

  const staffByEmail = async (email: string) => (await db.select().from(schema.users).where(eq(schema.users.email, email)))[0];
  const subjectByCode = async (code: string) => (await db.select().from(schema.subjects).where(eq(schema.subjects.code, code)))[0];
  const asha = await staffByEmail("staff.asha@demo.test");
  const mohan = await staffByEmail("staff.mohan@demo.test");
  const ds = await subjectByCode("21CS32");
  const dbms = await subjectByCode("21CS53");
  const ml = await subjectByCode("21CS62");
  if (!asha || !mohan || !ds || !dbms || !ml) {
    console.log("seed-classroom: demo staff or subjects missing, skipped.");
    return;
  }

  async function makeRequest(opts: {
    code: string;
    staffId: string;
    subjectId: string;
    title: string;
    questionText: string;
    dueAt: Date;
    latePolicy: "block" | "accept_late";
    status: "open" | "closed";
    closedReason?: "manual" | "deadline";
    usns: string[];
  }) {
    const existing = await db.select().from(schema.submissionRequests).where(eq(schema.submissionRequests.code, opts.code));
    if (existing.length) return null;
    const [row] = await db
      .insert(schema.submissionRequests)
      .values({
        subjectId: opts.subjectId,
        staffId: opts.staffId,
        code: opts.code,
        title: opts.title,
        questionText: opts.questionText,
        dueAt: opts.dueAt,
        latePolicy: opts.latePolicy,
        status: opts.status,
        closedAt: opts.status === "closed" ? hoursAgo(24) : null,
        closedReason: opts.status === "closed" ? (opts.closedReason ?? "manual") : null,
        academicYear: year,
        createdBy: opts.staffId,
      })
      .returning();
    await db.insert(schema.enrollments).values(opts.usns.map((usn) => ({ requestId: row.id, usn, createdBy: opts.staffId })));
    return row;
  }

  async function addQuestion(requestId: string, text: string, dept: string, subject: string, code: string, staffId: string, deptId: string) {
    const stored = await storeBuffer(dirs.questionFiles(year, dept, subject, code), "q1", "pdf", minimalPdf(text));
    const [m] = await db
      .insert(schema.mediaFiles)
      .values({ originalName: "question-sheet.pdf", storedPath: stored.storedPath, mimeType: EXT_MIME.pdf, sizeBytes: stored.sizeBytes, sha256: stored.sha256, uploadedBy: staffId, departmentId: deptId, kind: "question", createdBy: staffId })
      .returning();
    await db.insert(schema.questionFiles).values({ requestId, mediaFileId: m.id, order: 0 });
  }

  async function submit(requestId: string, usn: string, kind: "pdf" | "png", label: string, receivedAt: Date, isLate = false) {
    const full = await getRequestById(requestId);
    if (!full) return;
    const data = kind === "pdf" ? minimalPdf(`${label} by ${usn}`) : await png(60 + (usn.charCodeAt(usn.length - 1) % 9) * 15, 90, 160);
    await commitSubmission({
      full,
      usn,
      isLate,
      ip: "10.0.0.20",
      userAgent: "Mozilla/5.0 (Linux; Android 14; demo) Mobile Safari/537.36",
      receivedAt,
      files: [{ source: { data }, originalName: kind === "pdf" ? `${label.toLowerCase().replace(/\s+/g, "-")}.pdf` : "photo-of-answer.png", ext: kind }],
    });
  }

  // 1. Open request, Dr. Asha Rao, Data Structures: 8 enrolled, 3 submitted (one with two versions)
  const open = await makeRequest({
    code: "DEMOOPEN",
    staffId: asha.id,
    subjectId: ds.id,
    title: "Assignment 2: Linked lists",
    questionText: "Implement a singly linked list in C with insert, delete and reverse. Submit your source code with a short write-up of the complexity of each operation, as one PDF.",
    dueAt: new Date(Date.now() + 5 * 24 * 3600_000),
    latePolicy: "block",
    status: "open",
    usns: usnRange("1MS23CI", 1, 8),
  });
  if (open) {
    await addQuestion(open.id, "Assignment 2: Linked lists", "CSE", ds.code, open.code, asha.id, ds.departmentId);
    await submit(open.id, "1MS23CI001", "pdf", "Assignment 2", hoursAgo(30));
    await submit(open.id, "1MS23CI002", "pdf", "Assignment 2", hoursAgo(20));
    await submit(open.id, "1MS23CI002", "pdf", "Assignment 2 revised", hoursAgo(3));
    await submit(open.id, "1MS23CI004", "png", "Assignment 2", hoursAgo(6));
  }

  // 2. Closed request, Dr. Asha Rao, DBMS: 6 enrolled, 4 submitted, one late (late policy accepted, closed by hand)
  const closed = await makeRequest({
    code: "DEMOCLSD",
    staffId: asha.id,
    subjectId: dbms.id,
    title: "ER diagram for a library",
    questionText: "Draw an ER diagram for a library with members, books, loans and fines. Mark keys and cardinalities. Upload a PDF or a clear photo.",
    dueAt: new Date(Date.now() - 6 * 24 * 3600_000),
    latePolicy: "accept_late",
    status: "closed",
    closedReason: "manual",
    usns: usnRange("1MS22CI", 10, 15),
  });
  if (closed) {
    await addQuestion(closed.id, "ER diagram for a library", "CSE", dbms.code, closed.code, asha.id, dbms.departmentId);
    await submit(closed.id, "1MS22CI010", "pdf", "ER diagram", hoursAgo(8 * 24));
    await submit(closed.id, "1MS22CI011", "png", "ER diagram", hoursAgo(7 * 24));
    await submit(closed.id, "1MS22CI012", "pdf", "ER diagram", hoursAgo(6.5 * 24));
    await submit(closed.id, "1MS22CI013", "pdf", "ER diagram late", hoursAgo(5 * 24), true);
  }

  // 3. Open request, Prof. Mohan Kumar, Machine Learning: lets you check that staff only see their own
  const other = await makeRequest({
    code: "DEMOMLAB",
    staffId: mohan.id,
    subjectId: ml.id,
    title: "Lab record: linear regression",
    questionText: "Upload your lab record for experiment 4 as a PDF.",
    dueAt: new Date(Date.now() + 2 * 24 * 3600_000),
    latePolicy: "accept_late",
    status: "open",
    usns: usnRange("1MS22CI", 30, 34),
  });
  if (other) await submit(other.id, "1MS22CI031", "pdf", "Lab record", hoursAgo(5));

  const n = await db.select().from(schema.submissionRequests).where(and(eq(schema.submissionRequests.academicYear, year)));
  console.log(`Classroom demo: ${n.length} submission requests. Student links: /s/DEMOOPEN (open), /s/DEMOCLSD (closed), /s/DEMOMLAB (Mohan's).`);
}
