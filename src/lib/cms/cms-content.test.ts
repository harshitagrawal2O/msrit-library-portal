// Run: npx tsx src/lib/cms/cms-content.test.ts
import assert from "node:assert/strict";
import { DEFAULT_HOME, homeSchema, normalizeSections, resolveHome } from "./home-config";
import { parseSection, toAnchor } from "./sections";
import { questionSchema } from "../ask-librarian";

const t = (name: string, fn: () => void) => {
  fn();
  console.log("ok  ", name);
};

t("anchor names are plain lowercase slugs", () => {
  assert.equal(toAnchor("Topics for Case Studies"), "topics-for-case-studies");
  assert.equal(toAnchor("  Caf\u00e9 / Menu!! "), "cafe-menu");
  assert.equal(toAnchor("javascript:alert(1)"), "javascript-alert-1");
  assert.equal(toAnchor(""), "");
});

t("table section pads short rows and keeps the header flag", () => {
  const r = parseSection({ id: "a", type: "table", data: { columns: ["Day", "Time"], rows: [["Mon"], ["Tue", "9", "extra"]] } } as never);
  assert.ok(r.ok, r.ok ? "" : String(r.error));
  if (!r.ok) return;
  const d = r.section.data as { rows: string[][]; rowHeaders: boolean };
  assert.deepEqual(d.rows[0], ["Mon", ""]);
  assert.equal(d.rows[1].length, 2);
  assert.equal(d.rowHeaders, true);
});

t("every section accepts an anchorId and sanitizes it", () => {
  const r = parseSection({ id: "a", type: "text", data: { body: "x", anchorId: "My Section" } } as never);
  assert.ok(r.ok);
  if (r.ok) assert.equal((r.section.data as { anchorId: string }).anchorId, "my-section");
});

t("home defaults validate and an unset or damaged setting falls back to them", () => {
  const d = DEFAULT_HOME();
  assert.ok(homeSchema.safeParse(d).success);
  assert.deepEqual(resolveHome(undefined), d);
  assert.deepEqual(resolveHome({ stats: "nonsense" }), d);
  assert.deepEqual(resolveHome(JSON.parse(JSON.stringify(d))), d);
});

t("home schema refuses unsafe links and pictures", () => {
  const d = DEFAULT_HOME();
  assert.equal(homeSchema.safeParse({ ...d, hero: { ...d.hero, ctas: [{ label: "x", href: "javascript:alert(1)" }] } }).success, false);
  assert.equal(homeSchema.safeParse({ ...d, resources: [{ ...d.resources[0], image: "/etc/passwd" }] }).success, false);
  assert.equal(normalizeSections([{ id: "stats", visible: false }]).length, 10);
});

t("question form: strict validation", () => {
  const ok = { name: "Asha Rao", email: "asha@example.com", category: "Reference help", question: "How do I find past papers?" };
  assert.ok(questionSchema.safeParse(ok).success);
  assert.equal(questionSchema.safeParse({ ...ok, email: "a@b" }).success, false);
  assert.equal(questionSchema.safeParse({ ...ok, email: "a@b.com\r\nBcc: x@y.com" }).success, false);
  assert.equal(questionSchema.safeParse({ ...ok, name: "A\nBcc: x" }).success, false);
  assert.equal(questionSchema.safeParse({ ...ok, category: "Other" }).success, false);
  assert.equal(questionSchema.safeParse({ ...ok, question: "short" }).success, false);
  assert.equal(questionSchema.safeParse({ ...ok, question: "x".repeat(2001) }).success, false);
});
