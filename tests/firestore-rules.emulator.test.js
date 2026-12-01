// Behavioral rules tests against the Firestore emulator (no npm packages).
// Run: firebase emulators:exec --only firestore --project demo-tm "node tests/firestore-rules.emulator.test.js"
// Without the emulator (FIRESTORE_EMULATOR_HOST unset) the file skips.
// Invented data only.
"use strict";

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!HOST) { console.log("skipped (no FIRESTORE_EMULATOR_HOST)"); process.exit(0); }

const PROJECT = process.env.GCLOUD_PROJECT || "demo-tm";
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
const YOSSI = "yossib@tskeng-il.co.il";

let failed = 0, passed = 0;
function is(name, cond, extra) {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("  FAIL " + name + (extra ? "  " + extra : "")); }
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function userToken(email) {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: "none", typ: "JWT" }) + "." + b64({
    iss: "https://securetoken.google.com/" + PROJECT, aud: PROJECT, auth_time: now, iat: now, exp: now + 3600,
    sub: email, user_id: email, email, email_verified: true, firebase: { sign_in_provider: "google.com", identities: {} },
  }) + ".";
}
const AS = { admin: "owner", yossi: userToken(YOSSI), other: userToken("someone@example.com"), anon: null };

const val = (v) => v === null ? { nullValue: null } : typeof v === "boolean" ? { booleanValue: v }
  : typeof v === "number" ? { integerValue: String(v) } : { stringValue: String(v) };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]));

async function call(who, method, path, body) {
  const headers = { "Content-Type": "application/json" };
  if (AS[who]) headers.Authorization = "Bearer " + AS[who];
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return res.status;
}
const docName = (rel) => `projects/${PROJECT}/databases/(default)/documents/${rel}`;
// Patch with an update mask; serverTime fields use the REQUEST_TIME transform.
async function patch(who, rel, data, serverTime = []) {
  const write = {
    update: { name: docName(rel), fields: fields(data) },
    updateMask: { fieldPaths: Object.keys(data) },
  };
  if (serverTime.length) write.updateTransforms = serverTime.map((f) => ({ fieldPath: f, setToServerValue: "REQUEST_TIME" }));
  return call(who, "POST", ":commit", { writes: [write] });
}

(async () => {
  await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  const item = { id: "i_1", section: "info", title: "Invented item", project: "P", link: "", status: "", seenAt: null, seenBy: "", decision: "" };
  await call("admin", "PATCH", "/teams/main/infoItems/i_1", { fields: fields(item) });
  await call("admin", "PATCH", "/teams/main/digests/michal", { fields: fields({ bot: "michal", summary: "invented" }) });
  await call("admin", "PATCH", "/teams/main/agenda/2026-12-01", { fields: fields({ date: "2026-12-01", syncedAt: "x" }) });

  console.log("infoItems read");
  is("Yossi gets an item", await call("yossi", "GET", "/teams/main/infoItems/i_1") === 200);
  is("Yossi lists items", await call("yossi", "GET", "/teams/main/infoItems") === 200);
  is("someone else cannot get", await call("other", "GET", "/teams/main/infoItems/i_1") === 403);
  is("someone else cannot list", await call("other", "GET", "/teams/main/infoItems") === 403);
  is("signed out cannot get", await call("anon", "GET", "/teams/main/infoItems/i_1") === 403);

  console.log("infoItems marks");
  let s = await patch("yossi", "teams/main/infoItems/i_1", { seenBy: YOSSI, decision: "relevant" }, ["seenAt"]);
  is("Yossi marks seen (server time, own email, decision)", s === 200, "status " + s);
  is("Yossi unmarks", await patch("yossi", "teams/main/infoItems/i_1", { seenAt: null, seenBy: "", decision: "" }) === 200);
  is("cannot change the title", await patch("yossi", "teams/main/infoItems/i_1", { title: "changed" }) === 403);
  is("cannot set seenBy to someone else", await patch("yossi", "teams/main/infoItems/i_1", { seenBy: "x@example.com" }, ["seenAt"]) === 403);
  is("cannot set an unknown decision", await patch("yossi", "teams/main/infoItems/i_1", { decision: "maybe" }) === 403);
  is("seenAt must be the server time", await call("yossi", "POST", ":commit", { writes: [{
    update: { name: docName("teams/main/infoItems/i_1"), fields: { seenAt: { timestampValue: "2020-01-01T00:00:00Z" } } },
    updateMask: { fieldPaths: ["seenAt"] } }] }) === 403);
  is("someone else cannot mark", await patch("other", "teams/main/infoItems/i_1", { seenBy: "someone@example.com" }, ["seenAt"]) === 403);
  is("Yossi cannot create an item", await call("yossi", "PATCH", "/teams/main/infoItems/i_new", { fields: fields(item) }) === 403);
  is("Yossi cannot delete an item", await call("yossi", "DELETE", "/teams/main/infoItems/i_1") === 403);

  console.log("digests");
  is("Yossi reads a digest", await call("yossi", "GET", "/teams/main/digests/michal") === 200);
  is("someone else cannot read a digest", await call("other", "GET", "/teams/main/digests/michal") === 403);
  is("Yossi cannot write a digest", await patch("yossi", "teams/main/digests/michal", { summary: "x" }) === 403);
  is("Yossi cannot delete a digest", await call("yossi", "DELETE", "/teams/main/digests/michal") === 403);

  console.log("agenda");
  is("Yossi reads a day", await call("yossi", "GET", "/teams/main/agenda/2026-12-01") === 200);
  is("Yossi lists the agenda", await call("yossi", "GET", "/teams/main/agenda") === 200);
  is("someone else cannot read the agenda", await call("other", "GET", "/teams/main/agenda/2026-12-01") === 403);
  is("signed out cannot list the agenda", await call("anon", "GET", "/teams/main/agenda") === 403);
  is("Yossi cannot write a day", await patch("yossi", "teams/main/agenda/2026-12-01", { date: "x" }) === 403);
  is("Yossi cannot create _dates", await call("yossi", "PATCH", "/teams/main/agenda/_dates", { fields: fields({ syncedAt: "x" }) }) === 403);
  is("Yossi cannot delete a day", await call("yossi", "DELETE", "/teams/main/agenda/2026-12-01") === 403);

  console.log("unrelated paths stay closed");
  is("other collections denied", await call("yossi", "GET", "/teams/main/other/x") === 403);
  is("someone else cannot list tasks", await call("other", "GET", "/teams/main/tasks") === 403);

  console.log("");
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
