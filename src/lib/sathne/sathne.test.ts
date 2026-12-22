import assert from "node:assert/strict";
import { test } from "node:test";
import { looksLikeCredential } from "./credentials";
import { looksLikeGroqKey, stateFor } from "./key";
import { open, seal } from "../secret-box";
import { sealSession, unsealSession } from "../vtu/session";
import { take } from "../rate-limit";

test("rotation state: OK under 7 days, DUE from 7, OVERDUE after 10", () => {
  assert.equal(stateFor(null, 7), "none");
  assert.equal(stateFor(0, 7), "ok");
  assert.equal(stateFor(6, 7), "ok");
  assert.equal(stateFor(7, 7), "due");
  assert.equal(stateFor(10, 7), "due");
  assert.equal(stateFor(11, 7), "overdue");
});

test("groq key shape", () => {
  assert.equal(looksLikeGroqKey("gsk_" + "a".repeat(40)), true);
  assert.equal(looksLikeGroqKey("sk-" + "a".repeat(40)), false);
  assert.equal(looksLikeGroqKey("gsk_short"), false);
  assert.equal(looksLikeGroqKey("gsk_" + "a".repeat(40) + " extra"), false);
});

test("secret box round trip, purpose separation and tamper detection", () => {
  const s = seal("purpose-a", "hello world");
  assert.equal(open("purpose-a", s), "hello world");
  assert.equal(open("purpose-b", s), null);
  const parts = s.split(".");
  parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("AA") ? "BB" : "AA");
  assert.equal(open("purpose-a", parts.join(".")), null);
  assert.equal(open("purpose-a", "garbage"), null);
  assert.equal(open("purpose-a", seal("purpose-a", "x".repeat(5000), true)), "x".repeat(5000));
});

test("vtu session cookie: sealed, expires, never contains the cookies in clear", () => {
  const v = sealSession({ name: "Test", cookies: { "MapMyAccess-auth-token": "TOKEN-VALUE-123" }, exp: Date.now() + 1000 });
  assert.ok(!v.includes("TOKEN-VALUE-123"));
  assert.equal(unsealSession(v)?.cookies["MapMyAccess-auth-token"], "TOKEN-VALUE-123");
  assert.equal(unsealSession(v, Date.now() + 5000), null);
  assert.equal(unsealSession("nope"), null);
  assert.equal(unsealSession(undefined), null);
});

test("credential guard", () => {
  assert.equal(looksLikeCredential("my password is hunter2"), true);
  assert.equal(looksLikeCredential("password: abc123"), true);
  assert.equal(looksLikeCredential("a@b.com and password x"), true);
  assert.equal(looksLikeCredential("a@b.com Secr3t!"), true);
  assert.equal(looksLikeCredential("here is gsk_abcdefghijklmnop"), true);
  assert.equal(looksLikeCredential("4111 1111 1111 1111"), true);
  assert.equal(looksLikeCredential("how do I reset my VTU password?"), false);
  assert.equal(looksLikeCredential("Is the library open now?"), false);
});

test("rate limiter allows the limit then refuses", () => {
  const k = `t-${Date.now()}`;
  for (let i = 0; i < 3; i++) assert.equal(take(k, 3, 60_000).ok, true);
  const r = take(k, 3, 60_000);
  assert.equal(r.ok, false);
  assert.ok(r.retryAfter >= 1);
});
