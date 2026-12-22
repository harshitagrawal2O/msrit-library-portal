import "server-only";
import { z } from "zod";
import { currentAcademicYear } from "@/lib/settings";
import { isUuid } from "./access";
import { validYearLabel } from "./constants";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Filters from the query string, validated. Year defaults to the current academic year; "all" means every year. */
export async function parseListFilters(sp: SP) {
  const current = await currentAcademicYear();
  const rawYear = one(sp.year);
  const year = rawYear === "all" ? "all" : rawYear && validYearLabel(rawYear) ? rawYear : current;
  const dept = one(sp.dept);
  const q = z.string().trim().max(100).safeParse(one(sp.q) ?? "");
  return {
    current,
    yearValue: year,
    year: year === "all" ? undefined : year,
    departmentId: dept && isUuid(dept) ? dept : undefined,
    q: q.success && q.data ? q.data : undefined,
  };
}
