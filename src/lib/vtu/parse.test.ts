import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { greetingName, isVtuProxyHost, linkOnlyResult, looksLoggedOut, parseCounter, parseResults, safeResultUrl } from "./parse";

const fx = (n: string) => readFileSync(path.join(process.cwd(), "src", "lib", "vtu", "__fixtures__", n), "utf8");

test("parses Emerald cards", () => {
  const { results, unavailable } = parseResults(fx("fss-emerald.html"));
  assert.equal(unavailable, false);
  assert.equal(results.length, 8);
  const r = results[0];
  assert.equal(r.title, "Machine Learning Applications");
  assert.equal(r.publisher, "Emerald");
  assert.equal(r.type, "book-chapter");
  assert.equal(r.doi, "10.1561/978-1-63828-053-820251004");
  assert.match(r.url, /^https:\/\/www-emerald-com\.access\.vtuconsortium\.com\//);
  const withAbs = results.find((x) => x.abstractSnippet);
  assert.ok(withAbs);
  assert.ok(withAbs.abstractSnippet.length <= 400);
  assert.ok(!withAbs.abstractSnippet.includes("<"));
  assert.ok(results.some((x) => x.authors === "Brett Lantz"));
});

test("parses EBSCO cards and ignores non-DOI ids", () => {
  const { results } = parseResults(fx("fss-ebsco.html"));
  assert.equal(results.length, 6);
  assert.ok(results.every((r) => r.url.includes(".access.vtuconsortium.com/")));
  assert.ok(results.some((r) => r.doi === "10.1016/j.apergo.2026.104902"));
  assert.ok(results.some((r) => r.doi === ""));
});

test("flags an unavailable publisher", () => {
  const shown = '<div id="federatedSearchDiv"><div class="publisherUnavailable" id="x" style="">Temporarily unavailable</div></div>';
  assert.equal(parseResults(shown).unavailable, true);
  const hidden = '<div id="federatedSearchDiv"><div class="publisherUnavailable" id="x" style="display:none;"></div></div>';
  assert.equal(parseResults(hidden).unavailable, false);
});

test("counter lines", () => {
  const rows = parseCounter('{"id":"65a76da4c8e95916203978e3","count":1006424,"name":"Springer"}\n{"id":"bad","count":1}\nnot json\n{"id":"65a76ff6c8e95916203978e5","count":0,"name":"IEEE"}');
  assert.deepEqual(rows.map((r) => [r.name, r.count]), [["Springer", 1006424], ["IEEE", 0]]);
});

test("only VTU proxy and DOI links pass", () => {
  assert.equal(safeResultUrl("javascript:alert(1)"), "");
  assert.equal(safeResultUrl("https://evil.example.com/x"), "");
  assert.equal(safeResultUrl("https://evil.com/.access.vtuconsortium.com/"), "");
  assert.ok(safeResultUrl("http://link-springer-com.access.vtuconsortium.com/openurl/fulltext?id=doi:1"));
});

test("login page detection and greeting", () => {
  assert.equal(looksLoggedOut('<form><input type="password"></form>'), true);
  assert.equal(looksLoggedOut(fx("fss-emerald.html")), false);
  assert.equal(greetingName("Welcome Mr. ANAND K<script>"), "Mr. ANAND Kscript");
});

test("IEEE and ScienceDirect are link-only deep links through the VTU proxy", () => {
  const ieee = linkOnlyResult("65a76ff6c8e95916203978e5", "machine learning");
  assert.equal(ieee?.status, "link_only");
  assert.equal(ieee?.searchUrl, "https://ieeexplore-ieee-org.access.vtuconsortium.com/search/searchresult.jsp?queryText=machine%20learning&newsearch=true");
  const sd = linkOnlyResult("65bb9fff6b83b5a1605a8f4b", "a&b=c");
  assert.equal(sd?.searchUrl, "https://www-sciencedirect-com.access.vtuconsortium.com/search?qs=a%26b%3Dc");
  assert.equal(linkOnlyResult("65a76da4c8e95916203978e3", "x"), null);
});

test("proxy host check", () => {
  assert.equal(isVtuProxyHost("www-emerald-com.access.vtuconsortium.com"), true);
  assert.equal(isVtuProxyHost("access.vtuconsortium.com"), false);
  assert.equal(isVtuProxyHost("evil.com"), false);
});
