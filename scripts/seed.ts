/**
 * Development demo data: departments, one account per role, subjects and staff assignments.
 * Idempotent. Refuses to run in production. Other workstreams add their own sample content in scripts/seed-*.ts
 * and call them from here (see bottom).
 */
import { eq } from "drizzle-orm";
import { getDb, schema } from "../src/db";
import { hashPassword } from "../src/lib/auth/password";
import { currentAcademicYear } from "../src/lib/settings";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed in production.");
  process.exit(1);
}

export const DEMO_PASSWORD = "Library@2026demo";

const DEPTS = [
  { name: "Computer Science and Engineering", code: "CSE", slug: "cse" },
  { name: "Information Science and Engineering", code: "ISE", slug: "ise" },
  { name: "Artificial Intelligence and Machine Learning", code: "AIML", slug: "aiml" },
  { name: "Computer Science and Engineering (AI and Data Science)", code: "CI", slug: "ci" },
  { name: "Electronics and Communication Engineering", code: "ECE", slug: "ece" },
  { name: "Mechanical Engineering", code: "ME", slug: "me" },
];

async function main() {
  const db = await getDb();
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const year = await currentAcademicYear();

  const deptByCode: Record<string, string> = {};
  for (const d of DEPTS) {
    const [row] = await db.insert(schema.departments).values(d).onConflictDoNothing().returning();
    const id = row?.id ?? (await db.select().from(schema.departments).where(eq(schema.departments.code, d.code)))[0].id;
    deptByCode[d.code] = id;
  }

  async function user(name: string, email: string, role: "super_admin" | "librarian" | "hod" | "staff", departmentId?: string) {
    const [row] = await db
      .insert(schema.users)
      .values({ name, email, role, status: "active", mustChangePassword: false, passwordHash, departmentId: role === "hod" ? departmentId : null })
      .onConflictDoNothing()
      .returning();
    const u = row ?? (await db.select().from(schema.users).where(eq(schema.users.email, email)))[0];
    if (role === "staff" && departmentId) {
      await db.insert(schema.departmentMemberships).values({ userId: u.id, departmentId }).onConflictDoNothing();
    }
    return u;
  }

  await user("System Administrator", "admin@demo.test", "super_admin");
  await user("Chief Librarian", "librarian@demo.test", "librarian");
  await user("HOD CSE", "hod.cse@demo.test", "hod", deptByCode.CSE);
  await user("HOD ISE", "hod.ise@demo.test", "hod", deptByCode.ISE);
  await user("HOD AIML", "hod.aiml@demo.test", "hod", deptByCode.AIML);
  const s1 = await user("Dr. Asha Rao", "staff.asha@demo.test", "staff", deptByCode.CSE);
  const s2 = await user("Prof. Mohan Kumar", "staff.mohan@demo.test", "staff", deptByCode.CSE);
  await user("Prof. Divya Nair", "staff.divya@demo.test", "staff", deptByCode.ISE);

  const SUBJECTS = [
    { name: "Data Structures and Applications", code: "21CS32", departmentId: deptByCode.CSE, semester: 3, scheme: "2021" },
    { name: "Database Management Systems", code: "21CS53", departmentId: deptByCode.CSE, semester: 5, scheme: "2021" },
    { name: "Machine Learning", code: "21CS62", departmentId: deptByCode.CSE, semester: 6, scheme: "2021" },
    { name: "Operating Systems", code: "21IS42", departmentId: deptByCode.ISE, semester: 4, scheme: "2021" },
  ];
  const subjectIds: string[] = [];
  for (const s of SUBJECTS) {
    const [row] = await db.insert(schema.subjects).values(s).onConflictDoNothing().returning();
    const id =
      row?.id ??
      (await db.select().from(schema.subjects).where(eq(schema.subjects.code, s.code)))[0].id;
    subjectIds.push(id);
  }
  for (const [u, sid] of [[s1, subjectIds[0]], [s1, subjectIds[1]], [s2, subjectIds[2]]] as const) {
    await db.insert(schema.staffAssignments).values({ userId: u.id, subjectId: sid, academicYear: year }).onConflictDoNothing();
  }

  console.log("\nSeeded. Demo accounts (all use the same password):");
  console.log(`  password: ${DEMO_PASSWORD}`);
  for (const e of ["admin", "librarian", "hod.cse", "hod.ise", "hod.aiml", "staff.asha", "staff.mohan", "staff.divya"]) console.log(`  ${e}@demo.test`);

  // Workstreams add sample content here, each guarded and idempotent.
  for (const f of ["./seed-site", "./seed-library-content", "./seed-material", "./seed-classroom"]) {
    try {
      const mod = await import(f);
      await mod.default?.();
    } catch (e) {
      if (!(e as { code?: string }).code?.includes("MODULE_NOT_FOUND") && !/Cannot find module|Cannot find package/.test(String(e))) throw e;
    }
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
