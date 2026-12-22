import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  bigint,
} from "drizzle-orm/pg-core";

/**
 * Data model from the PRD. Every table has id, created_at, updated_at, created_by; deletes are soft (deleted_at).
 * Deviations from the PRD, each flagged in docs/PRD_GAPS.md:
 *  - submission_files: a submission version can hold several files (the PRD allows 5 files per submission but
 *    lists a single media_file_id on Submission).
 *  - settings, auth_tokens, sessions, upload_log, news_items, staff_subject catalogue helpers are additions.
 */

const id = () => uuid("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const stamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  createdBy: uuid("created_by"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const ROLES = ["super_admin", "librarian", "hod", "staff"] as const;
export type Role = (typeof ROLES)[number];
export const USER_STATUSES = ["invited", "active", "disabled"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const departments = pgTable(
  "departments",
  {
    id: id(),
    name: text("name").notNull(),
    code: text("code").notNull(), // e.g. ML
    slug: text("slug").notNull(),
    status: text("status", { enum: ["active", "archived"] }).notNull().default("active"),
    ...stamps(),
  },
  (t) => [uniqueIndex("departments_slug_uq").on(t.slug), uniqueIndex("departments_code_uq").on(t.code)],
);

export const users = pgTable(
  "users",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull(), // stored lower-case
    passwordHash: text("password_hash"), // null until the invite is accepted
    role: text("role", { enum: ROLES }).notNull(),
    status: text("status", { enum: USER_STATUSES }).notNull().default("invited"),
    mustChangePassword: boolean("must_change_password").notNull().default(true),
    /** HOD accounts belong to a department, not a person. Staff use department_memberships. */
    departmentId: uuid("department_id").references(() => departments.id),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    ...stamps(),
  },
  (t) => [
    uniqueIndex("users_email_uq").on(t.email),
    // one HOD account per department
    uniqueIndex("users_one_hod_per_dept_uq")
      .on(t.departmentId)
      .where(sql`${t.role} = 'hod' and ${t.deletedAt} is null`),
  ],
);

export const departmentMemberships = pgTable(
  "department_memberships",
  {
    userId: uuid("user_id").notNull().references(() => users.id),
    departmentId: uuid("department_id").notNull().references(() => departments.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by"),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.departmentId] })],
);

/** Server-side sessions. The cookie holds a random token; only its SHA-256 is stored. */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha256(token)
    userId: uuid("user_id").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** One-time links: account invite (valid 72 h) and password reset. Only the hash is stored. */
export const authTokens = pgTable(
  "auth_tokens",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id),
    type: text("type", { enum: ["invite", "reset"] }).notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by"),
  },
  (t) => [uniqueIndex("auth_tokens_hash_uq").on(t.tokenHash)],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid("updated_by"),
});

export const mediaFiles = pgTable(
  "media_files",
  {
    id: id(),
    originalName: text("original_name").notNull(),
    storedPath: text("stored_path").notNull(), // relative to LIBRARY_DATA_DIR
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    sha256: text("sha256").notNull(),
    uploadedBy: uuid("uploaded_by"), // null for student uploads (see submissions.usn)
    departmentId: uuid("department_id").references(() => departments.id),
    kind: text("kind", { enum: ["site", "resource", "coursepack", "submission", "question", "hod_request"] }).notNull(),
    width: integer("width"),
    height: integer("height"),
    alt: text("alt"),
    ...stamps(),
  },
  (t) => [index("media_sha_idx").on(t.sha256), index("media_kind_idx").on(t.kind)],
);

export const pages = pgTable(
  "pages",
  {
    id: id(),
    title: text("title").notNull(), // draft title
    slug: text("slug").notNull(),
    departmentId: uuid("department_id").references(() => departments.id), // null = site page
    menuOrder: integer("menu_order").notNull().default(0),
    showInMenu: boolean("show_in_menu").notNull().default(true),
    visibility: text("visibility", { enum: ["public", "hidden"] }).notNull().default("public"),
    status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
    pendingApproval: boolean("pending_approval").notNull().default(false), // HOD-6
    publishedVersionId: uuid("published_version_id"),
    ...stamps(),
  },
  (t) => [
    uniqueIndex("pages_slug_dept_uq").on(t.slug, sql`coalesce(${t.departmentId}, '00000000-0000-0000-0000-000000000000')`),
  ],
);

/** Draft sections. The public site renders the snapshot in page_versions, never this table. */
export const sections = pgTable(
  "sections",
  {
    id: id(),
    pageId: uuid("page_id").notNull().references(() => pages.id),
    type: text("type").notNull(), // text|image|banner|video|gallery|cards|links|notices|file|button|contact
    order: integer("order").notNull().default(0),
    data: jsonb("data").notNull().default({}),
    hidden: boolean("hidden").notNull().default(false),
    ...stamps(),
  },
  (t) => [index("sections_page_idx").on(t.pageId, t.order)],
);

export const pageVersions = pgTable(
  "page_versions",
  {
    id: id(),
    pageId: uuid("page_id").notNull().references(() => pages.id),
    snapshot: jsonb("snapshot").notNull(), // { title, sections: [{type, data, hidden}] }
    publishedBy: uuid("published_by"),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
    note: text("note"),
    ...stamps(),
  },
  (t) => [index("page_versions_page_idx").on(t.pageId, t.publishedAt)],
);

export const newsItems = pgTable("news_items", {
  id: id(),
  title: text("title").notNull(),
  body: text("body"),
  href: text("href"),
  eventDate: timestamp("event_date", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  ...stamps(),
});

/** Questions sent through the public "Ask a librarian" form (workstream CMS). The librarian marks each one answered. */
export const QUESTION_STATUSES = ["new", "answered"] as const;
export const askQuestions = pgTable(
  "ask_librarian_questions",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    category: text("category").notNull(),
    question: text("question").notNull(),
    status: text("status", { enum: QUESTION_STATUSES }).notNull().default("new"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    answeredBy: uuid("answered_by"),
    /** Whether the librarian was emailed (false when mail delivery failed; the row is still kept). */
    notified: boolean("notified").notNull().default(false),
    ip: text("ip"),
    ...stamps(),
  },
  (t) => [index("ask_questions_status_idx").on(t.status, t.createdAt)],
);

export const subjects = pgTable(
  "subjects",
  {
    id: id(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    departmentId: uuid("department_id").notNull().references(() => departments.id),
    semester: integer("semester").notNull(),
    scheme: text("scheme").notNull(),
    ...stamps(),
  },
  (t) => [uniqueIndex("subjects_code_dept_scheme_uq").on(t.departmentId, t.code, t.scheme)],
);

export const staffAssignments = pgTable(
  "staff_assignments",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id),
    subjectId: uuid("subject_id").notNull().references(() => subjects.id),
    academicYear: text("academic_year").notNull(), // e.g. 2026-27
    ...stamps(),
  },
  (t) => [uniqueIndex("staff_assign_uq").on(t.userId, t.subjectId, t.academicYear)],
);

/** HOD uploads: syllabus, question papers, lab manuals, other. */
export const resources = pgTable("resources", {
  id: id(),
  departmentId: uuid("department_id").notNull().references(() => departments.id),
  title: text("title").notNull(),
  type: text("type", { enum: ["syllabus", "question_paper", "lab_manual", "other"] }).notNull(),
  semester: integer("semester"),
  visibility: text("visibility", { enum: ["everyone", "campus", "staff"] }).notNull().default("everyone"),
  mediaFileId: uuid("media_file_id").notNull().references(() => mediaFiles.id),
  previousFiles: jsonb("previous_files").notNull().default([]), // [{mediaFileId, replacedAt}]
  ...stamps(),
});

export const COURSE_PACK_SECTIONS = ["notes", "ppt", "question_papers", "assignments", "model_answers", "sample_answers"] as const;
export type CoursePackSection = (typeof COURSE_PACK_SECTIONS)[number];

export const coursePacks = pgTable(
  "course_packs",
  {
    id: id(),
    subjectId: uuid("subject_id").notNull().references(() => subjects.id),
    academicYear: text("academic_year").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    visibility: text("visibility", { enum: ["public", "campus", "hidden"] }).notNull().default("campus"),
    archived: boolean("archived").notNull().default(false), // read-only after year roll-over
    ...stamps(),
  },
  (t) => [uniqueIndex("course_packs_subject_year_uq").on(t.subjectId, t.academicYear)],
);

export const coursePackItems = pgTable(
  "course_pack_items",
  {
    id: id(),
    coursePackId: uuid("course_pack_id").notNull().references(() => coursePacks.id),
    section: text("section", { enum: COURSE_PACK_SECTIONS }).notNull(),
    title: text("title").notNull(),
    order: integer("order").notNull().default(0),
    mediaFileId: uuid("media_file_id").references(() => mediaFiles.id),
    source: text("source", { enum: ["librarian", "staff", "submission"] }).notNull(),
    visible: boolean("visible").notNull().default(true),
    unit: text("unit"),
    fileType: text("file_type"), // tag chosen by staff
    previousFiles: jsonb("previous_files").notNull().default([]),
    submissionId: uuid("submission_id"), // when source = submission
    showUsn: boolean("show_usn").notNull().default(false),
    usn: text("usn"), // copied from the submission, shown only when showUsn
    ...stamps(),
  },
  (t) => [index("cp_items_pack_idx").on(t.coursePackId, t.section, t.order)],
);

export const submissionRequests = pgTable(
  "submission_requests",
  {
    id: id(),
    subjectId: uuid("subject_id").notNull().references(() => subjects.id),
    staffId: uuid("staff_id").notNull().references(() => users.id),
    code: text("code").notNull(), // short link slug, at least 6 random characters
    title: text("title").notNull(),
    questionText: text("question_text").notNull().default(""),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    latePolicy: text("late_policy", { enum: ["block", "accept_late"] }).notNull().default("block"),
    allowedTypes: jsonb("allowed_types").notNull().default(["pdf", "docx", "pptx", "xlsx", "jpg", "png", "zip", "mp4"]),
    maxSizeMb: integer("max_size_mb").notNull().default(50),
    maxFiles: integer("max_files").notNull().default(5),
    status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedReason: text("closed_reason", { enum: ["manual", "deadline"] }),
    academicYear: text("academic_year").notNull(),
    ...stamps(),
  },
  (t) => [uniqueIndex("requests_code_uq").on(t.code)],
);

export const questionFiles = pgTable("question_files", {
  id: id(),
  requestId: uuid("request_id").notNull().references(() => submissionRequests.id),
  mediaFileId: uuid("media_file_id").notNull().references(() => mediaFiles.id),
  order: integer("order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const enrollments = pgTable(
  "enrollments",
  {
    id: id(),
    requestId: uuid("request_id").notNull().references(() => submissionRequests.id),
    usn: text("usn").notNull(), // upper-case, trimmed
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by"),
  },
  (t) => [uniqueIndex("enroll_req_usn_uq").on(t.requestId, t.usn)],
);

export const submissions = pgTable(
  "submissions",
  {
    id: id(),
    requestId: uuid("request_id").notNull().references(() => submissionRequests.id),
    usn: text("usn").notNull(),
    version: integer("version").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    isLate: boolean("is_late").notNull().default(false),
    ip: text("ip"),
    userAgent: text("user_agent"),
    receiptCode: text("receipt_code").notNull(),
    ...stamps(),
  },
  (t) => [uniqueIndex("submissions_req_usn_ver_uq").on(t.requestId, t.usn, t.version)],
);

export const submissionFiles = pgTable("submission_files", {
  id: id(),
  submissionId: uuid("submission_id").notNull().references(() => submissions.id),
  mediaFileId: uuid("media_file_id").notNull().references(() => mediaFiles.id),
  order: integer("order").notNull().default(0),
});

export const hodRequests = pgTable("hod_requests", {
  id: id(),
  departmentId: uuid("department_id").notNull().references(() => departments.id),
  type: text("type", { enum: ["add_to_website", "buy_books", "publish_notice", "other"] }).notNull(),
  message: text("message").notNull(),
  status: text("status", { enum: ["open", "in_progress", "done"] }).notNull().default("open"),
  reply: text("reply"),
  attachments: jsonb("attachments").notNull().default([]), // media file ids
  ...stamps(),
});

/** Append-only. The application never updates or deletes rows here. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    actorUserId: uuid("actor_user_id"),
    actorLabel: text("actor_label").notNull(), // user name, or the USN for students
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    departmentId: uuid("department_id"), // lets a HOD see "own dept" activity
    details: jsonb("details").notNull().default({}),
    ip: text("ip"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_at_idx").on(t.at), index("audit_dept_idx").on(t.departmentId, t.at)],
);

/** Every upload attempt, accepted or rejected. */
export const uploadLog = pgTable(
  "upload_log",
  {
    id: id(),
    actorUserId: uuid("actor_user_id"),
    usn: text("usn"),
    requestId: uuid("request_id"),
    kind: text("kind").notNull(),
    fileName: text("file_name").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    result: text("result", { enum: ["accepted", "rejected"] }).notNull(),
    reason: text("reason"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    deviceType: text("device_type"), // mobile | tablet | desktop
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("upload_log_req_idx").on(t.requestId, t.at)],
);
