// Run: npx tsx src/lib/packs/cidr.test.ts
import assert from "node:assert/strict";
import { ipInAnyCidr, ipInCidr, cidrProblem } from "./cidr";
import { itemDecision, packDecision } from "./visibility";

const t = (name: string, fn: () => void) => {
  fn();
  console.log("ok  ", name);
};

t("ipv4 inside and outside", () => {
  assert.equal(ipInCidr("10.20.5.9", "10.20.0.0/16"), true);
  assert.equal(ipInCidr("10.21.0.1", "10.20.0.0/16"), false);
  assert.equal(ipInCidr("192.168.1.77", "192.168.1.0/24"), true);
  assert.equal(ipInCidr("192.168.2.1", "192.168.1.0/24"), false);
});
t("edge lengths", () => {
  assert.equal(ipInCidr("1.2.3.4", "0.0.0.0/0"), true);
  assert.equal(ipInCidr("1.2.3.4", "1.2.3.4/32"), true);
  assert.equal(ipInCidr("1.2.3.5", "1.2.3.4/32"), false);
  assert.equal(ipInCidr("1.2.3.4", "1.2.3.4"), true); // single address, no slash
  assert.equal(ipInCidr("10.0.0.255", "10.0.0.0/25"), false);
  assert.equal(ipInCidr("10.0.0.127", "10.0.0.0/25"), true);
});
t("ipv6 and mapped ipv4", () => {
  assert.equal(ipInCidr("2001:db8::1", "2001:db8::/32"), true);
  assert.equal(ipInCidr("2001:db9::1", "2001:db8::/32"), false);
  assert.equal(ipInCidr("::1", "::1/128"), true);
  assert.equal(ipInCidr("::ffff:10.20.5.9", "10.20.0.0/16"), true);
  assert.equal(ipInCidr("::ffff:10.21.5.9", "10.20.0.0/16"), false);
  assert.equal(ipInCidr("10.20.5.9", "2001:db8::/32"), false); // families differ
  assert.equal(ipInCidr("[2001:db8::5]", "2001:db8::/32"), true);
});
t("bad input never matches", () => {
  assert.equal(ipInCidr("not-an-ip", "10.0.0.0/8"), false);
  assert.equal(ipInCidr("10.0.0.1", "10.0.0.0/33"), false);
  assert.equal(ipInCidr("10.0.0.1", "10.0.0.0/8/2"), false);
  assert.equal(ipInCidr("10.0.0.1", "garbage/8"), false);
  assert.equal(ipInCidr("999.1.1.1", "10.0.0.0/8"), false);
  assert.equal(ipInAnyCidr(null, ["10.0.0.0/8"]), false);
  assert.equal(ipInAnyCidr("10.0.0.1", []), false);
  assert.equal(ipInAnyCidr("10.0.0.1", ["bad", "10.0.0.0/8"]), true);
  assert.notEqual(cidrProblem("10.0.0.0/40"), null);
  assert.equal(cidrProblem("10.0.0.0/8"), null);
});
t("visibility rules", () => {
  const anon = { privileged: false, signedIn: false, onCampusNetwork: false };
  assert.equal(packDecision("public", anon), "allow");
  assert.equal(packDecision("campus", anon), "campus_denied");
  assert.equal(packDecision("campus", { ...anon, onCampusNetwork: true }), "allow");
  assert.equal(packDecision("campus", { ...anon, signedIn: true }), "allow");
  assert.equal(packDecision("hidden", { ...anon, signedIn: true, onCampusNetwork: true }), "hidden");
  assert.equal(packDecision("hidden", { ...anon, privileged: true }), "allow");
  assert.equal(itemDecision("public", false, anon), "hidden");
  assert.equal(itemDecision("public", false, { ...anon, privileged: true }), "allow");
});
console.log("all passed");
