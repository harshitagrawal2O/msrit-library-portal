import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { diskUsage, dataRoot, folderSize } from "@/lib/storage";

/** Written by the backup script (workstream F) as .data/backup-status.json:
 *  { "lastRunAt": "2026-12-16T02:00:00Z", "result": "ok" | "failed", "message": "text", "lastRestoreTestAt": "2026-12-01T10:00:00Z" } */
export type BackupStatus =
  | { recorded: false }
  | { recorded: true; lastRunAt: Date | null; result: "ok" | "failed" | "unknown"; message: string; lastRestoreTestAt: Date | null; unreadable?: boolean };

const asDate = (v: unknown): Date | null => {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

export async function readBackupStatus(): Promise<BackupStatus> {
  const file = process.env.BACKUP_STATUS_FILE ?? path.join(process.cwd(), ".data", "backup-status.json");
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    return { recorded: false };
  }
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    const result = j.result === "ok" || j.result === "failed" ? j.result : "unknown";
    return { recorded: true, lastRunAt: asDate(j.lastRunAt), result, message: typeof j.message === "string" ? j.message.slice(0, 500) : "", lastRestoreTestAt: asDate(j.lastRestoreTestAt) };
  } catch {
    return { recorded: true, lastRunAt: null, result: "unknown", message: "The backup status file could not be read.", lastRestoreTestAt: null, unreadable: true };
  }
}

export type DiskLevel = "ok" | "warn" | "error";
/** PRD LIB-8 and NOT-3: warning at 80 percent, error at 90 percent of the volume. */
export const diskLevel = (usedPercent: number): DiskLevel => (usedPercent >= 90 ? "error" : usedPercent >= 80 ? "warn" : "ok");

export async function storageReport() {
  const [volume, site, departments, coursepacks, submissions, incoming] = await Promise.all([
    diskUsage(),
    folderSize(path.join(dataRoot(), "site")),
    folderSize(path.join(dataRoot(), "departments")),
    folderSize(path.join(dataRoot(), "coursepacks")),
    folderSize(path.join(dataRoot(), "submissions")),
    folderSize(path.join(dataRoot(), "_incoming")),
  ]);
  const db = await getDb();
  const perDepartment = await db
    .select({
      id: schema.departments.id,
      name: schema.departments.name,
      code: schema.departments.code,
      status: schema.departments.status,
      bytes: sql<number>`coalesce(sum(${schema.mediaFiles.sizeBytes}) filter (where ${schema.mediaFiles.deletedAt} is null), 0)::float8`,
      files: sql<number>`count(${schema.mediaFiles.id}) filter (where ${schema.mediaFiles.deletedAt} is null)::int`,
    })
    .from(schema.departments)
    .leftJoin(schema.mediaFiles, eq(schema.mediaFiles.departmentId, schema.departments.id))
    .where(isNull(schema.departments.deletedAt))
    .groupBy(schema.departments.id)
    .orderBy(schema.departments.name);
  const [siteRow] = await db
    .select({ bytes: sql<number>`coalesce(sum(${schema.mediaFiles.sizeBytes}), 0)::float8` })
    .from(schema.mediaFiles)
    .where(and(isNull(schema.mediaFiles.departmentId), isNull(schema.mediaFiles.deletedAt)));
  return {
    volume,
    level: diskLevel(volume.usedPercent),
    kinds: [
      { label: "Website images and files", bytes: site },
      { label: "Department files and requests", bytes: departments },
      { label: "Course packs", bytes: coursepacks },
      { label: "Student submissions", bytes: submissions },
      { label: "Waiting uploads (temporary)", bytes: incoming },
    ],
    perDepartment: perDepartment.map((d) => ({ ...d, bytes: Number(d.bytes), files: Number(d.files) })),
    unassignedBytes: Number(siteRow?.bytes ?? 0),
  };
}
