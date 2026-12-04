// Tiny no-dependency tests for bridge/logic.js
// Run: node tests/bridge-logic.test.js
"use strict";

const TMBridge = require("../bridge/logic.js");

let failed = 0;
let passed = 0;
function eq(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("  FAIL " + name + "\n       got:      " + a + "\n       expected: " + e); }
}
function is(name, cond) { eq(name, !!cond, true); }

const TOKENS = {
  "tok-michal": { source: "michal-mail", name: "michal" },
  "tok-joe": { source: "joe", name: "joe" },
  "tok-ido": { source: "ido", name: "ido" },
  "tok-shaked": { source: "shaked", name: "shaked" },
};

function handler(opts) {
  const deps = TMBridge.createMemoryDeps(Object.assign({
    tokenMap: TOKENS,
    nowMs: function () { return 1700000000000; },
    mintId: function () { return "t_fixed00001"; },
    migrationDone: true,
  }, opts || {}));
  return { handle: TMBridge.createHandler(deps), deps: deps };
}

function req(over) {
  return Object.assign({
    token: "tok-michal",
    op: "addTask",
    source: "michal-mail",
    idempotencyKey: "michal-mail:msg-1",
    payload: { title: "From mail" },
  }, over);
}

const { handle: H, deps } = handler();

console.log("validation");
eq("unknown op", H({ token: "tok-michal", op: "nope", idempotencyKey: "k", payload: {} }).body.code, "invalid");
eq("missing key", H({ token: "tok-michal", op: "addTask", payload: { title: "x" } }).http, 400);
eq("missing token", H(req({ token: "" })).http, 401);
eq("unknown token", H(req({ token: "nope" })).body.code, "unauthorized");
eq("bad source enum", H(req({ source: "unknown-bot" })).http, 400);
eq("source mismatch is 403", H(req({ token: "tok-ido", source: "michal-mail" })).http, 403);
eq("addTask without title", H(req({ payload: {} })).body.error, "title");
eq("bad due", H(req({ payload: { title: "x", due: "tomorrow" } })).body.code, "invalid");
eq("bad duration", H(req({ payload: { title: "x", durationMin: 10, durationMax: 5 } })).body.code, "invalid");
eq("duration over 14400", H(req({ payload: { title: "x", durationMin: 1, durationMax: 14401 } })).body.error, "duration");
eq("bad durationUnit", H(req({ payload: { title: "x", durationUnit: "week" } })).body.error, "durationUnit");
const dur = handler({ mintId: function () { return "t_dur0000001"; } });
is("duration 14400 with unit ok", dur.handle(req({
  idempotencyKey: "m:long",
  payload: { title: "long", durationMin: 480, durationMax: 14400, durationUnit: "day" },
})).body.ok);
eq("stored duration max", dur.deps.tasks["t_dur0000001"].doc.durationMax, 14400);
eq("stored durationUnit", dur.deps.tasks["t_dur0000001"].doc.durationUnit, "day");
eq("protected field", H(req({ payload: { title: "x", source: "joe" } })).body.error, "protected field");
eq("update without id", H(req({ op: "updateTask", payload: { title: "x" } })).http, 400);
eq("update status done rejected", H(req({
  op: "updateTask", payload: { id: "t_x", status: "done" },
})).body.error, "use markDone");

console.log("authz matrix");
is("bot addTask ok", H(req()).body.ok === true);
eq("forced awaitingReview", deps.tasks["t_fixed00001"].doc.awaitingReview, true);
eq("source stamped", deps.tasks["t_fixed00001"].doc.source, "michal-mail");

deps.tasks["t_q"] = {
  doc: { id: "t_q", title: "q", source: "michal-mail", awaitingReview: true, status: "todo", version: 1 },
  updateTime: "ts-1",
};
is("bot may edit own queued task", H(req({
  op: "updateTask", idempotencyKey: "m:upd1", payload: { id: "t_q", title: "q2" },
})).body.ok);

deps.tasks["t_approved"] = {
  doc: { id: "t_approved", title: "a", source: "michal-mail", awaitingReview: false, status: "todo", version: 1 },
  updateTime: "ts-1",
};
eq("edit after approve is a proposal", H(req({
  op: "updateTask", idempotencyKey: "m:upd2", payload: { id: "t_approved", title: "nope" },
})).body.code, "proposed");
eq("approved title unchanged", deps.tasks["t_approved"].doc.title, "a");

deps.tasks["t_ron"] = {
  doc: { id: "t_ron", title: "r", source: "ron-site", awaitingReview: true, status: "todo", version: 1 },
  updateTime: "ts-1",
};
eq("edit of another bot is a proposal", H(req({
  op: "updateTask", idempotencyKey: "m:upd3", payload: { id: "t_ron", title: "nope" },
})).body.code, "proposed");
eq("other bot title unchanged", deps.tasks["t_ron"].doc.title, "r");

eq("bot cannot markDone", H(req({
  op: "markDone", idempotencyKey: "m:done", payload: { id: "t_q" },
})).http, 403);
eq("bot cannot approve", H(req({
  op: "approveTask", idempotencyKey: "m:appr", payload: { id: "t_q" },
})).http, 403);

is("joe can markDone another's task", H(req({
  token: "tok-joe", source: "joe", op: "markDone",
  idempotencyKey: "joe:done1", payload: { id: "t_ron" },
})).body.ok);
eq("marked done", deps.tasks["t_ron"].doc.status, "done");

is("joe can approve", H(req({
  token: "tok-joe", source: "joe", op: "approveTask",
  idempotencyKey: "joe:appr1", payload: { id: "t_q" },
})).body.ok);
eq("approved", deps.tasks["t_q"].doc.awaitingReview, false);

eq("missing task is 404", H(req({
  token: "tok-joe", source: "joe", op: "markDone",
  idempotencyKey: "joe:miss", payload: { id: "t_nope" },
})).http, 404);

console.log("shaked");
const shaked = handler({ mintId: function () { return "t_shaked0001"; } });
is("shaked addTask ok", shaked.handle(req({
  token: "tok-shaked", source: "shaked", idempotencyKey: "shaked:add1",
  payload: { title: "From shaked" },
})).body.ok);
eq("shaked awaitingReview", shaked.deps.tasks["t_shaked0001"].doc.awaitingReview, true);
eq("shaked cannot markDone", shaked.handle(req({
  token: "tok-shaked", source: "shaked", op: "markDone",
  idempotencyKey: "shaked:done", payload: { id: "t_shaked0001" },
})).http, 403);
eq("shaked cannot approve", shaked.handle(req({
  token: "tok-shaked", source: "shaked", op: "approveTask",
  idempotencyKey: "shaked:appr", payload: { id: "t_shaked0001" },
})).http, 403);
shaked.deps.tasks["t_other"] = {
  doc: { id: "t_other", title: "o", source: "michal-mail", awaitingReview: true, status: "todo", version: 1 },
  updateTime: "ts-1",
};
eq("shaked edit of another bot is a proposal", shaked.handle(req({
  token: "tok-shaked", source: "shaked", op: "updateTask",
  idempotencyKey: "shaked:upd", payload: { id: "t_other", title: "no" },
})).body.code, "proposed");
eq("shaked did not change the other title", shaked.deps.tasks["t_other"].doc.title, "o");

console.log("markDone and setDue replay");
const field = handler();
field.deps.tasks["t_field"] = {
  doc: { id: "t_field", title: "f", source: "ron-site", awaitingReview: true, status: "todo", due: "", version: 1 },
  updateTime: "ts-1",
};
const done1 = field.handle(req({
  token: "tok-joe", source: "joe", op: "markDone",
  idempotencyKey: "joe:field-done", payload: { id: "t_field" },
}));
const doneVersion = field.deps.tasks["t_field"].doc.version;
const doneUpdateTime = field.deps.tasks["t_field"].updateTime;
const doneReplay = field.handle(req({
  token: "tok-joe", source: "joe", op: "markDone",
  idempotencyKey: "joe:field-done", payload: { id: "t_field" },
}));
is("markDone ok", done1.body.ok);
eq("markDone status", field.deps.tasks["t_field"].doc.status, "done");
eq("markDone replay is 200", doneReplay.http, 200);
eq("markDone replay same taskId", doneReplay.body.taskId, "t_field");
eq("markDone replay does not bump version", field.deps.tasks["t_field"].doc.version, doneVersion);
eq("markDone replay does not rewrite", field.deps.tasks["t_field"].updateTime, doneUpdateTime);

field.deps.tasks["t_due"] = {
  doc: { id: "t_due", title: "d", source: "michal-mail", awaitingReview: true, status: "todo", due: "", version: 1 },
  updateTime: "ts-1",
};
const due1 = field.handle(req({
  op: "setDue", idempotencyKey: "michal:due1", payload: { id: "t_due", due: "2026-12-01" },
}));
const dueVersion = field.deps.tasks["t_due"].doc.version;
const dueUpdateTime = field.deps.tasks["t_due"].updateTime;
const dueReplay = field.handle(req({
  op: "setDue", idempotencyKey: "michal:due1", payload: { id: "t_due", due: "2026-12-01" },
}));
is("setDue ok", due1.body.ok);
eq("setDue value", field.deps.tasks["t_due"].doc.due, "2026-12-01");
eq("setDue replay is 200", dueReplay.http, 200);
eq("setDue replay same taskId", dueReplay.body.taskId, "t_due");
eq("setDue replay does not bump version", field.deps.tasks["t_due"].doc.version, dueVersion);
eq("setDue replay does not rewrite", field.deps.tasks["t_due"].updateTime, dueUpdateTime);

console.log("idempotency");
const idemp = handler({ mintId: function () { return "t_idemp00001"; } });
const first = idemp.handle(req({ idempotencyKey: "michal-mail:dup", payload: { title: "One" } }));
const replay = idemp.handle(req({ idempotencyKey: "michal-mail:dup", payload: { title: "One" } }));
is("first write ok", first.body.ok);
eq("replay same fingerprint is 200", replay.http, 200);
eq("replay returns same taskId", replay.body.taskId, first.body.taskId);
eq("no second task for replay", Object.keys(idemp.deps.tasks).filter((id) => idemp.deps.tasks[id].doc.title === "One").length, 1);
eq("different payload same key is 409", idemp.handle(req({
  idempotencyKey: "michal-mail:dup", payload: { title: "Two" },
})).http, 409);

console.log("rate limit");
const rate = {};
let n = 0;
const limited = handler({
  rateLimit: 2, rateBuckets: rate, rateWindowMs: 60000,
  nowMs: function () { return 1000; },
  mintId: function () { n += 1; return "t_rate" + n; },
});
is("rate 1 ok", limited.handle(req({ idempotencyKey: "r1", payload: { title: "a" } })).body.ok);
is("rate 2 ok", limited.handle(req({ idempotencyKey: "r2", payload: { title: "b" } })).body.ok);
eq("rate 3 is 429", limited.handle(req({ idempotencyKey: "r3", payload: { title: "c" } })).http, 429);

console.log("migration flag (safe refuse)");
const pending = handler({ migrationDone: false });
eq("refuses before MIGRATION_DONE", pending.handle(req()).body.code, "migration_pending");
eq("http 403", pending.handle(req({ idempotencyKey: "p2" })).http, 403);
eq("no task written", Object.keys(pending.deps.tasks).length, 0);

console.log("updateTime conflict");
const conf = handler();
conf.deps.tasks["t_c"] = {
  doc: { id: "t_c", title: "c", source: "michal-mail", awaitingReview: true, status: "todo", version: 1 },
  updateTime: "ts-old",
};
const origCommit = conf.deps.commitTask;
conf.deps.commitTask = function (w) {
  // Simulate a stale precondition vs a newer store.
  if (w.updateTime === "ts-old") {
    this.tasks["t_c"].updateTime = "ts-new";
  }
  return origCommit.call(this, w);
}.bind(conf.deps);
// After we bump updateTime, commitTask's own check will see mismatch
eq("stale updateTime is 409", conf.handle(req({
  op: "updateTask", idempotencyKey: "m:conflict", payload: { id: "t_c", title: "newer" },
})).http, 409);

console.log("drive queue expansion");
const ops = TMBridge.expandDriveQueueFile("file123", {
  source: "michal-mail",
  addTasks: [{ title: "A" }, { id: "t_keep", title: "B" }],
  markDone: ["t_1"],
  setDue: [{ id: "t_2", due: "2026-12-01" }],
});
eq("expanded count", ops.length, 4);
eq("add key uses index", ops[0].idempotencyKey, "drive:file123:add:0");
eq("add key uses id", ops[1].idempotencyKey, "drive:file123:add:t_keep");
eq("markDone op", ops[2].op, "markDone");
eq("setDue payload", ops[3].payload, { id: "t_2", due: "2026-12-01" });
is("audit does not include titles", deps.audit.every((a) => !("title" in a) && !("notes" in a) && !("token" in a)));

console.log("proposals");
const prop = handler({ mintId: function () { return "t_prop000001"; } });
prop.deps.tasks["t_own"] = {
  doc: { id: "t_own", title: "own", source: "michal-mail", createdBy: "michal-mail", awaitingReview: true, status: "todo", version: 1 },
  updateTime: "ts-1",
};
prop.deps.tasks["t_other"] = {
  doc: { id: "t_other", title: "other", source: "ron-site", createdBy: "ron-site", awaitingReview: true, status: "todo", due: "", version: 1 },
  updateTime: "ts-1",
};
prop.deps.tasks["t_live"] = {
  doc: { id: "t_live", title: "live", source: "michal-mail", createdBy: "michal-mail", awaitingReview: false, status: "todo", due: "", version: 1, createdAt: "2026-11-01" },
  updateTime: "ts-1",
};
is("own queued update applied", prop.handle(req({
  op: "updateTask", idempotencyKey: "michal:own", payload: { id: "t_own", title: "own2" },
})).body.ok);
eq("own title applied", prop.deps.tasks["t_own"].doc.title, "own2");
const setDueOther = prop.handle(req({
  op: "setDue", idempotencyKey: "michal:due-other", payload: { taskId: "t_other", due: "2026-12-02" },
}));
eq("setDue on another bot is proposed", setDueOther.body.code, "proposed");
eq("other due unchanged", prop.deps.tasks["t_other"].doc.due, "");
eq("edit proposal kind", prop.deps.tasks["t_other"].doc.proposals[0].kind, "edit");
eq("edit proposal by", prop.deps.tasks["t_other"].doc.proposals[0].by, "michal-mail");
const proposedDone = prop.handle(req({
  op: "proposeDone", idempotencyKey: "michal:pd1", payload: { taskId: "t_other", note: "finished on site" },
}));
const proposedReplay = prop.handle(req({
  op: "proposeDone", idempotencyKey: "michal:pd1", payload: { taskId: "t_other", note: "finished on site" },
}));
eq("proposeDone proposed", proposedDone.body.code, "proposed");
eq("proposeDone status unchanged", prop.deps.tasks["t_other"].doc.status, "todo");
eq("proposeDone one proposal of kind done", prop.deps.tasks["t_other"].doc.proposals.filter((p) => p.kind === "done").length, 1);
eq("proposeDone replay same id", proposedReplay.body.proposalId, proposedDone.body.proposalId);
eq("proposeDone replay does not duplicate", prop.deps.tasks["t_other"].doc.proposals.filter((p) => p.kind === "done").length, 1);
eq("bot cannot accept", prop.handle(req({
  op: "acceptProposal", idempotencyKey: "michal:acc", payload: { taskId: "t_other", proposalId: proposedDone.body.proposalId },
})).http, 403);
eq("bot cannot reject", prop.handle(req({
  op: "rejectProposal", idempotencyKey: "michal:rej", payload: { taskId: "t_other", proposalId: proposedDone.body.proposalId },
})).http, 403);
const accepted = prop.handle(req({
  token: "tok-joe", source: "joe", op: "acceptProposal", idempotencyKey: "joe:acc-done",
  payload: { taskId: "t_other", proposalId: proposedDone.body.proposalId },
}));
const acceptedReplay = prop.handle(req({
  token: "tok-joe", source: "joe", op: "acceptProposal", idempotencyKey: "joe:acc-done",
  payload: { taskId: "t_other", proposalId: proposedDone.body.proposalId },
}));
is("joe accept ok", accepted.body.ok);
eq("accept marks done", prop.deps.tasks["t_other"].doc.status, "done");
eq("accept replay same task", acceptedReplay.body.taskId, "t_other");
eq("accept replay does not add proposals", prop.deps.tasks["t_other"].doc.proposals.filter((p) => p.kind === "done").length, 1);
const editProp = prop.deps.tasks["t_live"].doc;
const edit = prop.handle(req({
  op: "updateTask", idempotencyKey: "michal:edit-live", payload: { id: "t_live", title: "changed" },
}));
eq("approved own task is proposal", edit.body.code, "proposed");
eq("approved title unchanged", prop.deps.tasks["t_live"].doc.title, "live");
eq("joe rejects edit", prop.handle(req({
  token: "tok-joe", source: "joe", op: "rejectProposal", idempotencyKey: "joe:rej-edit",
  payload: { taskId: "t_live", proposalId: edit.body.proposalId },
})).body.code, "ok");
eq("rejected title still unchanged", prop.deps.tasks["t_live"].doc.title, "live");
eq("proposal rejected", prop.deps.tasks["t_live"].doc.proposals[0].state, "rejected");
is("joe setDue applies", prop.handle(req({
  token: "tok-joe", source: "joe", op: "setDue", idempotencyKey: "joe:due-live",
  payload: { id: "t_live", due: "2026-12-03" },
})).body.ok);
eq("joe due applied", prop.deps.tasks["t_live"].doc.due, "2026-12-03");

console.log("listTasks");
prop.deps.tasks["t_a"] = { doc: { id: "t_a", title: "A", status: "todo", due: "", areaId: "area_office", projectId: "p1", awaitingReview: true, createdAt: "2026-11-01", proposals: [{ state: "pending" }] }, updateTime: "ts" };
prop.deps.tasks["t_b"] = { doc: { id: "t_b", title: "B", status: "done", due: "2026-12-01", areaId: "area_pm", projectId: "p2", awaitingReview: false, createdAt: "2026-11-20" }, updateTime: "ts" };
prop.deps.tasks["t_c"] = { doc: { id: "t_c", title: "C", status: "todo", due: "", areaId: "area_office", projectId: "p1", awaitingReview: false, createdAt: "2026-10-01" }, updateTime: "ts" };
const page1 = prop.handle(req({ op: "listTasks", idempotencyKey: "", payload: { status: "todo", area: "area_office", limit: 1 } }));
eq("listTasks http", page1.http, 200);
eq("listTasks page size", page1.body.tasks.length, 1);
eq("listTasks first id", page1.body.tasks[0].id, "t_a");
eq("listTasks proposals count", page1.body.tasks[0].proposals, 1);
eq("listTasks has cursor", typeof page1.body.nextCursor, "string");
const page2 = prop.handle(req({ op: "listTasks", idempotencyKey: "michal:list2", payload: { status: "todo", area: "area_office", limit: 1, cursor: page1.body.nextCursor } }));
eq("listTasks second page", page2.body.tasks.map((t) => t.id), ["t_c"]);
eq("listTasks since filters", prop.handle(req({
  op: "listTasks", idempotencyKey: "michal:since", payload: { since: "2026-11-15", limit: 10 },
})).body.tasks.some((t) => t.id === "t_c"), false);
const blocked = handler({ migrationDone: false });
eq("listTasks migration pending", blocked.handle(req({ op: "listTasks", payload: {} })).body.code, "migration_pending");
eq("listTasks migration http", blocked.handle(req({ op: "listTasks", idempotencyKey: "x", payload: {} })).http, 403);

console.log("list filters, taskId, refs, calendar-agent");
const extra = handler({
  tokenMap: Object.assign({}, TOKENS, { "tok-cal": { source: "calendar-agent", name: "calendar" } }),
  teamState: {
    areas: [
      { id: "area_office", name: "משרד", visibility: "shared" },
      { id: "area_priv", name: "פרטי", visibility: "private", owner: "yossib@tskeng-il.co.il" },
    ],
    cities: [
      { id: "c_pub", name: "ציבורי", areaId: "area_office", projects: [
        { id: "p_pub", name: "גלוי", visibility: "shared" },
        { id: "p_priv", name: "מוסתר", visibility: "private" },
      ] },
      { id: "c_priv", name: "עיר פרטית", areaId: "area_priv", projects: [
        { id: "p_under", name: "מתחת", visibility: "shared" },
      ] },
    ],
  },
});
extra.deps.tasks["t_id"] = {
  doc: { id: "t_id", title: "id-or-taskId", source: "michal-mail", createdBy: "michal-mail", awaitingReview: true, status: "todo", due: "", version: 1 },
  updateTime: "ts-1",
};
is("updateTask accepts taskId", extra.handle(req({
  op: "updateTask", idempotencyKey: "michal:tid", payload: { taskId: "t_id", title: "via taskId" },
})).body.ok);
eq("updateTask taskId applied", extra.deps.tasks["t_id"].doc.title, "via taskId");
is("setDue accepts taskId", extra.handle(req({
  op: "setDue", idempotencyKey: "michal:tid-due", payload: { taskId: "t_id", due: "2026-11-20" },
})).body.ok);
eq("setDue taskId applied", extra.deps.tasks["t_id"].doc.due, "2026-11-20");
is("approveTask accepts taskId", extra.handle(req({
  token: "tok-joe", source: "joe", op: "approveTask", idempotencyKey: "joe:tid-appr", payload: { taskId: "t_id" },
})).body.ok);
eq("approveTask taskId applied", extra.deps.tasks["t_id"].doc.awaitingReview, false);
is("markDone accepts taskId", extra.handle(req({
  token: "tok-joe", source: "joe", op: "markDone", idempotencyKey: "joe:tid-done", payload: { taskId: "t_id" },
})).body.ok);
eq("markDone taskId applied", extra.deps.tasks["t_id"].doc.status, "done");

extra.deps.tasks["t_f1"] = { doc: { id: "t_f1", title: "in", status: "todo", source: "michal-mail", due: "2026-11-10", areaId: "area_office", projectId: "p_pub", cityId: "c_pub", awaitingReview: true, proposals: [{ id: "prop_a", kind: "edit", by: "michal-mail", at: "2026-11-01T00:00:00.000Z", state: "pending", fields: { title: "secret" }, note: "hide me" }] }, updateTime: "ts" };
extra.deps.tasks["t_f2"] = { doc: { id: "t_f2", title: "out", status: "todo", source: "ron-site", due: "2026-12-01", areaId: "area_office", projectId: "p_pub", cityId: "c_pub", awaitingReview: false }, updateTime: "ts" };
extra.deps.tasks["t_f3"] = { doc: { id: "t_f3", title: "empty", status: "todo", source: "michal-mail", due: "", areaId: "area_office", awaitingReview: true }, updateTime: "ts" };
const filtered = extra.handle(req({
  op: "listTasks", idempotencyKey: "michal:filters",
  payload: { awaitingReview: true, source: "michal-mail", dueFrom: "2026-11-01", dueTo: "2026-11-30", limit: 10 },
}));
eq("filters keep the in-range task", filtered.body.tasks.map((t) => t.id), ["t_f1"]);
const row = filtered.body.tasks[0];
eq("areaId projectId cityId", [row.areaId, row.projectId, row.cityId], ["area_office", "p_pub", "c_pub"]);
eq("deprecated aliases", [row.area, row.project], ["area_office", "p_pub"]);
eq("proposals still a count", row.proposals, 1);
eq("proposalsPending matches", row.proposalsPending, 1);
eq("proposalList shape", row.proposalList, [{ id: "prop_a", kind: "edit", by: "michal-mail", at: "2026-11-01T00:00:00.000Z", state: "pending" }]);
is("proposalList has no note", !("note" in row.proposalList[0]) && !("fields" in row.proposalList[0]));

const michalRefs = extra.handle(req({ op: "listRefs", idempotencyKey: "michal:refs", payload: {} }));
eq("listRefs code", michalRefs.body.code, "ok");
eq("non-admin areas", michalRefs.body.areas.map((a) => a.id), ["area_office"]);
eq("non-admin hides private project", michalRefs.body.projects.map((p) => p.id), ["p_pub"]);
eq("private project under shared city is hidden", michalRefs.body.projects.some((p) => p.id === "p_priv"), false);
eq("non-admin cities", michalRefs.body.cities.map((c) => c.id), ["c_pub"]);
eq("ref fields only", Object.keys(michalRefs.body.areas[0]).sort(), ["id", "name"]);
const joeRefs = extra.handle(req({ token: "tok-joe", source: "joe", op: "listRefs", idempotencyKey: "joe:refs", payload: {} }));
eq("admin sees private area", joeRefs.body.areas.map((a) => a.id).sort(), ["area_office", "area_priv"]);
eq("admin sees private project", joeRefs.body.projects.map((p) => p.id).sort(), ["p_priv", "p_pub", "p_under"]);
eq("listRefs migration pending", blocked.handle(req({ op: "listRefs", payload: {} })).body.code, "migration_pending");

const pageIds = ["t_abc", "t_ABD", "t-x", "T_1", "t_9"];
const paged = handler();
pageIds.forEach((id) => {
  paged.deps.tasks[id] = { doc: { id: id, title: id, status: "todo", due: "", awaitingReview: false }, updateTime: "ts" };
});
const seen = [];
let cursor = null;
let pages = 0;
do {
  const page = paged.handle(req({
    op: "listTasks",
    idempotencyKey: "michal:page:" + String(cursor || "start"),
    payload: { limit: 2, cursor: cursor },
  }));
  eq("page " + pages + " size", page.body.tasks.length, Math.min(2, pageIds.length - seen.length));
  page.body.tasks.forEach((t) => seen.push(t.id));
  cursor = page.body.nextCursor;
  pages++;
} while (cursor && pages < 10);
const codeUnit = pageIds.slice().sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
eq("pagination visits each id once", seen, codeUnit);
eq("pagination finished", cursor, null);

is("calendar-agent is a bot source", TMBridge.BOT_SOURCES.indexOf("calendar-agent") !== -1);
is("calendar-agent addTask ok", extra.handle(req({
  token: "tok-cal", source: "calendar-agent", op: "addTask", idempotencyKey: "cal:add1",
  payload: { title: "From calendar", id: "t_cal1" },
})).body.ok);
eq("calendar-agent awaitingReview", extra.deps.tasks["t_cal1"].doc.awaitingReview, true);
eq("calendar-agent source", extra.deps.tasks["t_cal1"].doc.source, "calendar-agent");

extra.deps.tasks["t_priv_task"] = {
  doc: { id: "t_priv_task", title: "private title", status: "todo", source: "michal-mail", visibility: "private", areaId: "area_office", projectId: "p_pub", cityId: "c_pub", awaitingReview: false },
  updateTime: "ts",
};
extra.deps.tasks["t_priv_area"] = {
  doc: { id: "t_priv_area", title: "area title", status: "todo", source: "michal-mail", visibility: "shared", areaId: "area_priv", projectId: "p_under", cityId: "c_priv", awaitingReview: false },
  updateTime: "ts",
};
const hidden = extra.handle(req({ op: "listTasks", idempotencyKey: "michal:priv", payload: { limit: 50 } }));
const hiddenIds = hidden.body.tasks.map((t) => t.id);
eq("non-admin omits private task", hiddenIds.indexOf("t_priv_task"), -1);
eq("non-admin omits task in private area", hiddenIds.indexOf("t_priv_area"), -1);
const adminList = extra.handle(req({
  token: "tok-joe", source: "joe", op: "listTasks", idempotencyKey: "joe:priv", payload: { limit: 50 },
}));
const adminIds = adminList.body.tasks.map((t) => t.id);
is("admin sees private task", adminIds.indexOf("t_priv_task") !== -1);
is("admin sees task in private area", adminIds.indexOf("t_priv_area") !== -1);

console.log("corrections");
const corr = handler({
  tokenMap: Object.assign({}, TOKENS, { "tok-yossi": { source: "yossi", name: "yossi" } }),
});
corr.deps.tasks["t_bot"] = {
  doc: { id: "t_bot", title: "From mail", source: "michal-mail", createdBy: "michal-mail", awaitingReview: true, status: "todo", due: "2026-11-01", version: 1 },
  updateTime: "ts-1",
};
eq("reason required", corr.handle(req({
  token: "tok-joe", source: "joe", op: "updateTask", idempotencyKey: "joe:no-reason",
  payload: { id: "t_bot", title: "Changed" },
})).body.error, "correctionReason required");
eq("title unchanged without reason", corr.deps.tasks["t_bot"].doc.title, "From mail");
eq("bad kind", corr.handle(req({
  token: "tok-joe", source: "joe", op: "setDue", idempotencyKey: "joe:bad-kind",
  payload: { taskId: "t_bot", due: "2026-12-01", correctionReason: { kind: "nope", reason: "because" } },
})).body.error, "kind");
eq("reason too long", corr.handle(req({
  token: "tok-joe", source: "joe", op: "updateTask", idempotencyKey: "joe:long",
  payload: { id: "t_bot", title: "X", correctionReason: { kind: "wording", reason: "x".repeat(501) } },
})).body.error, "reason");
eq("protected corrections on add", corr.handle(req({
  op: "addTask", idempotencyKey: "michal:corr-add",
  payload: { title: "N", corrections: [{ reason: "no" }] },
})).body.error, "protected field");
eq("protected corrections on update", corr.handle(req({
  token: "tok-joe", source: "joe", op: "updateTask", idempotencyKey: "joe:corr-field",
  payload: { id: "t_bot", title: "X", corrections: [] },
})).body.error, "protected field");
eq("addTask source yossi invalid", corr.handle(req({
  token: "tok-yossi", source: "yossi", op: "addTask", idempotencyKey: "yossi:add",
  payload: { title: "Nope" },
})).body.error, "source");
eq("updateTask source yossi invalid", corr.handle(req({
  token: "tok-yossi", source: "yossi", op: "updateTask", idempotencyKey: "yossi:upd",
  payload: { id: "t_bot", title: "Nope", correctionReason: { kind: "wording", reason: "no" } },
})).body.error, "source");
const fixed = corr.handle(req({
  token: "tok-yossi", source: "michal-mail", op: "updateTask", idempotencyKey: "yossi:fix1",
  payload: { taskId: "t_bot", title: "  Better title", correctionReason: { kind: "wording", reason: "  clearer  " } },
}));
is("admin update with reason ok", fixed.body.ok);
eq("title applied", corr.deps.tasks["t_bot"].doc.title, "  Better title");
eq("reason trimmed", corr.deps.tasks["t_bot"].doc.corrections[0].reason, "clearer");
eq("kind stored", corr.deps.tasks["t_bot"].doc.corrections[0].kind, "wording");
eq("by yossi", corr.deps.tasks["t_bot"].doc.corrections[0].by, "yossi");
eq("before title", corr.deps.tasks["t_bot"].doc.corrections[0].before.title, "From mail");
eq("after title", corr.deps.tasks["t_bot"].doc.corrections[0].after.title, "  Better title");
const audit = corr.deps.audit[corr.deps.audit.length - 1];
is("audit has no reason", !("reason" in audit) && !("before" in audit) && !("after" in audit));

corr.deps.tasks["t_bot"].doc.awaitingReview = false;
is("after approval reason optional", corr.handle(req({
  token: "tok-joe", source: "joe", op: "setDue", idempotencyKey: "joe:due-optional",
  payload: { id: "t_bot", due: "2026-12-02" },
})).body.ok);
eq("optional setDue applied", corr.deps.tasks["t_bot"].doc.due, "2026-12-02");
eq("no extra correction", corr.deps.tasks["t_bot"].doc.corrections.length, 1);
is("optional reason still recorded", corr.handle(req({
  token: "tok-joe", source: "joe", op: "setDue", idempotencyKey: "joe:due-noted",
  payload: { id: "t_bot", due: "2026-12-03", correctionReason: { kind: "date", reason: "moved" } },
})).body.ok);
eq("second correction stored", corr.deps.tasks["t_bot"].doc.corrections.length, 2);

const capped = [];
for (let i = 0; i < 20; i++) capped.push({ at: "2020-01-" + String(i + 1).padStart(2, "0"), reason: "old" + i, kind: "other", by: "joe", op: "updateTask" });
corr.deps.tasks["t_cap"] = {
  doc: { id: "t_cap", title: "cap", source: "ron-site", awaitingReview: true, status: "todo", due: "", version: 1, corrections: capped },
  updateTime: "ts-1",
};
is("cap write ok", corr.handle(req({
  token: "tok-joe", source: "joe", op: "updateTask", idempotencyKey: "joe:cap",
  payload: { id: "t_cap", title: "capped", correctionReason: { kind: "other", reason: "newest" } },
})).body.ok);
eq("cap stays 20", corr.deps.tasks["t_cap"].doc.corrections.length, 20);
eq("oldest dropped", corr.deps.tasks["t_cap"].doc.corrections[0].reason, "old1");
eq("newest kept", corr.deps.tasks["t_cap"].doc.corrections[19].reason, "newest");

corr.deps.tasks["t_ron_c"] = {
  doc: { id: "t_ron_c", title: "ron", source: "ron-site", awaitingReview: false, status: "todo", corrections: [{ at: "2026-11-02T00:00:00.000Z", by: "joe", op: "setDue", fields: { due: "2026-12-01" }, before: {}, after: {}, reason: "ron", kind: "date" }] },
  updateTime: "ts",
};
const ownList = corr.handle(req({
  op: "listCorrections", idempotencyKey: "michal:lc",
  payload: { source: "michal-mail", limit: 1 },
}));
eq("listCorrections own source", ownList.body.corrections.map((c) => c.taskId), ["t_bot"]);
eq("listCorrections has cursor", typeof ownList.body.nextCursor, "string");
const page2c = corr.handle(req({
  op: "listCorrections", idempotencyKey: "michal:lc2",
  payload: { source: "michal-mail", limit: 1, cursor: ownList.body.nextCursor },
}));
eq("listCorrections second page", page2c.body.corrections.length, 1);
eq("listCorrections pages differ", page2c.body.corrections[0].reason !== ownList.body.corrections[0].reason, true);
eq("non-admin other source", corr.handle(req({
  op: "listCorrections", idempotencyKey: "michal:lc-ron", payload: { source: "ron-site" },
})).http, 403);
const joeList = corr.handle(req({
  token: "tok-joe", source: "joe", op: "listCorrections", idempotencyKey: "joe:lc",
  payload: { source: "ron-site", since: "2026-01-01", limit: 10 },
}));
eq("admin lists other source", joeList.body.corrections.map((c) => c.taskId), ["t_ron_c"]);
eq("listCorrections source yossi invalid", corr.handle(req({
  token: "tok-joe", source: "joe", op: "listCorrections", idempotencyKey: "joe:lc-yossi",
  payload: { source: "yossi" },
})).body.error, "source");
const listed = corr.handle(req({ op: "listTasks", idempotencyKey: "michal:lc-tasks", payload: { limit: 50 } }));
const listedBot = listed.body.tasks.filter((t) => t.id === "t_bot")[0];
eq("listTasks returns corrections", listedBot.corrections.length, 2);

console.log("migration plan");
const secretTitle = "SECRET_TITLE_XYZ";
const secretNote = "SECRET_NOTE_XYZ";
const mig = TMBridge.planMigration({
  cities: [{ id: "c", areaId: "area_office", projects: [{ id: "p", tasks: [
    { id: "t_keep", title: secretTitle, notes: secretNote, duration: 60 },
    { title: secretTitle },
    { id: "t_keep", title: "dup" },
  ] }] }],
}, "2026-11-23");
eq("migration documents", mig.counts.documents, 1);
eq("migration problems", mig.problems, [{ code: "missing-id" }, { code: "duplicate-id", id: "t_keep" }]);
const migLog = TMBridge.migrationLogLines(mig).join("\n");
is("log has problem code", migLog.indexOf("problem missing-id") !== -1 && migLog.indexOf("problem duplicate-id id=t_keep") !== -1);
is("log has no title", migLog.indexOf(secretTitle) === -1);
is("log has no note", migLog.indexOf(secretNote) === -1);
eq("refuse done", TMBridge.evaluateMigrationRun({ migrationDone: "true", dryRun: { hash: "a" }, currentHash: "a", docs: [{ id: "t" }] }).error, "migration_done");
eq("refuse missing dry run", TMBridge.evaluateMigrationRun({ dryRun: null, currentHash: "a", docs: [{ id: "t" }] }).error, "missing_dry_run");
eq("refuse hash mismatch", TMBridge.evaluateMigrationRun({ dryRun: { hash: "a" }, currentHash: "b", docs: [{ id: "t" }] }).error, "hash_mismatch");
const skippedRun = TMBridge.evaluateMigrationRun({
  dryRun: { hash: "h" }, currentHash: "h", existingIds: ["t_keep"], docs: mig.docs.concat([{ id: "t_new", title: secretTitle }]),
});
eq("create-only skip", [skippedRun.ok, skippedRun.written, skippedRun.skipped, skippedRun.toWrite.map((d) => d.id)], [true, 1, 1, ["t_new"]]);

console.log("emails and optional contract fields");
const em = handler({ mintId: function () { return "t_mail000001"; } });
const mailUrl = "https://mail.google.com/mail/u/0/#inbox/secretthread";
const mailTitle = "Secret subject line";
is("addTask with emails ok", em.handle(req({
  idempotencyKey: "m:mail1",
  payload: { title: "With mail", emails: [{ title: " " + mailTitle + " ", url: mailUrl }], waitingOn: "המתכנן", waitingFollowUp: "2026-12-08" },
})).body.ok);
const emDoc = em.deps.tasks["t_mail000001"].doc;
eq("emails stored and trimmed", emDoc.emails, [{ title: mailTitle, url: mailUrl }]);
eq("waitingOn stored", emDoc.waitingOn, "המתכנן");
eq("waitingFollowUp stored", emDoc.waitingFollowUp, "2026-12-08");
is("audit has no mail url or title", JSON.stringify(em.deps.audit).indexOf("secretthread") === -1 && JSON.stringify(em.deps.audit).indexOf(mailTitle) === -1);
eq("emails title defaults", (function () {
  const h2 = handler({ mintId: function () { return "t_mail000002"; } });
  h2.handle(req({ idempotencyKey: "m:mail2", payload: { title: "x", emails: [{ url: mailUrl }] } }));
  return h2.deps.tasks["t_mail000002"].doc.emails[0].title;
})(), "שרשור מייל");
eq("http url rejected", H(req({ idempotencyKey: "m:bad1", payload: { title: "x", emails: [{ title: "t", url: "http://x.y" }] } })).body.error, "emails");
eq("javascript url rejected", H(req({ idempotencyKey: "m:bad2", payload: { title: "x", emails: [{ title: "t", url: "javascript:alert(1)" }] } })).body.error, "emails");
eq("emails not an array", H(req({ idempotencyKey: "m:bad3", payload: { title: "x", emails: "https://a.b" } })).body.error, "emails");
eq("more than 10 emails", H(req({ idempotencyKey: "m:bad4", payload: { title: "x", emails: Array.from({ length: 11 }, function () { return { url: mailUrl }; }) } })).body.error, "emails");
eq("bad waitingFollowUp", H(req({ idempotencyKey: "m:bad5", payload: { title: "x", waitingFollowUp: "next week" } })).body.error, "waitingFollowUp");
eq("bad focusDate", H(req({ idempotencyKey: "m:bad6", payload: { title: "x", focusDate: "today" } })).body.error, "focusDate");
eq("money must be boolean", H(req({ idempotencyKey: "m:bad7", payload: { title: "x", money: "yes" } })).body.error, "money");
eq("bad moneyKind", H(req({ idempotencyKey: "m:bad8", payload: { title: "x", money: true, moneyKind: "loan" } })).body.error, "moneyKind");
eq("bad amount", H(req({ idempotencyKey: "m:bad9", payload: { title: "x", amount: "1000" } })).body.error, "amount");
eq("bad kind", H(req({ idempotencyKey: "m:bad10", payload: { title: "x", kind: "idea" } })).body.error, "kind");
const q = handler({ mintId: function () { return "t_q000000001"; } });
is("question with recommendation ok", q.handle(req({ token: "tok-joe", source: "joe", idempotencyKey: "joe:q1",
  payload: { title: "Q?", kind: "question", recommendation: "Do X", money: true, moneyKind: "sign", amount: 1200, focusDate: "2026-12-01", firstStep: "Call" } })).body.ok);
const qd = q.deps.tasks["t_q000000001"].doc;
eq("home fields stored", [qd.kind, qd.recommendation, qd.money, qd.moneyKind, qd.amount, qd.focusDate, qd.firstStep], ["question", "Do X", true, "sign", 1200, "2026-12-01", "Call"]);
is("update with emails ok", em.handle(req({ op: "updateTask", idempotencyKey: "m:upd-mail",
  payload: { id: "t_mail000001", emails: [{ title: "Second", url: "https://mail.google.com/mail/u/0/#inbox/two" }] } })).body.ok);
eq("update replaced emails", em.deps.tasks["t_mail000001"].doc.emails.length, 1);
eq("update with bad email rejected", em.handle(req({ op: "updateTask", idempotencyKey: "m:upd-bad",
  payload: { id: "t_mail000001", emails: [{ url: "ftp://x" }] } })).body.error, "emails");

console.log("Yossi via Firebase ID token");
const yt = handler({ verifyIdToken: (t) => (t === "good-id-token" ? "yossib@tskeng-il.co.il" : t === "other-id-token" ? "someone@example.com" : "") });
yt.deps.tasks["t_rev"] = {
  doc: { id: "t_rev", title: "Bot title", source: "michal-mail", createdBy: "michal-mail", awaitingReview: true, status: "todo", due: "2026-12-05", version: 1 },
  updateTime: "ts-1",
};
const yreq = (over) => Object.assign({ idToken: "good-id-token", source: "michal-mail", op: "updateTask", idempotencyKey: "yossi-app:1",
  payload: { id: "t_rev", title: "Fixed title", correctionReason: { kind: "wording", reason: "clearer" } } }, over);
eq("wrong account rejected", yt.handle(yreq({ idToken: "other-id-token" })).http, 401);
eq("invalid token rejected", yt.handle(yreq({ idToken: "junk" })).http, 401);
eq("ID token cannot add tasks", yt.handle(yreq({ op: "addTask", idempotencyKey: "yossi-app:add", payload: { title: "x" } })).body.error, "op");
eq("ID token cannot approve", yt.handle(yreq({ op: "approveTask", idempotencyKey: "yossi-app:ap", payload: { id: "t_rev" } })).body.error, "op");
eq("edit in review without reason blocked", yt.handle(yreq({ idempotencyKey: "yossi-app:nr", payload: { id: "t_rev", title: "No reason" } })).body.error, "correctionReason required");
const yok = yt.handle(yreq());
is("edit with reason ok", yok.body.ok);
const ydoc = yt.deps.tasks["t_rev"].doc;
eq("edit applied, correction recorded by yossi", [ydoc.title, ydoc.corrections.length, ydoc.corrections[0].by, ydoc.corrections[0].reason, ydoc.corrections[0].before.title],
  ["Fixed title", 1, "yossi", "clearer", "Bot title"]);
eq("task source unchanged", ydoc.source, "michal-mail");
is("ID token never stored", !JSON.stringify(yt.deps.audit).includes("good-id-token") && !JSON.stringify(ydoc).includes("good-id-token"));
is("same request again is idempotent", yt.handle(yreq()).body.ok && yt.deps.tasks["t_rev"].doc.corrections.length === 1);

console.log("home marks need no reason");
is("Joe sets focus on a task in review", yt.handle(req({ token: "tok-joe", source: "joe", op: "updateTask", idempotencyKey: "joe:focus",
  payload: { id: "t_rev", focusDate: "2026-12-01", firstStep: "Call" } })).body.ok);
eq("focus stored, no new correction", [yt.deps.tasks["t_rev"].doc.focusDate, yt.deps.tasks["t_rev"].doc.corrections.length], ["2026-12-01", 1]);
eq("marks plus content still need a reason", yt.handle(req({ token: "tok-joe", source: "joe", op: "updateTask", idempotencyKey: "joe:mix",
  payload: { id: "t_rev", focusDate: "2026-12-02", title: "Sneaky" } })).body.error, "correctionReason required");

console.log("listInfoItems / listDigestMarks");
const INFO = [
  { id: "i_3080cb9decb72a6f", section: "tenders", title: "מכרז 14/2026", project: "P", link: "https://x/1", deadline: "2026-12-20", digestAt: "2026-12-01T06:00", seenAt: "2026-12-02T08:00:00.000Z", seenBy: "yossi", decision: "not_relevant", fileId: "f1", source: "michal-mail" },
  { id: "i_a", section: "waiting", title: "w", project: "P", link: "", digestAt: "2026-12-01T06:00", waitingOn: "Asaf", followUp: "2026-12-08", seenAt: null, seenBy: "", decision: "" },
  { id: "i_b", section: "info", title: "i", project: "", link: "https://x/2", digestAt: "2026-12-01T06:00", seenAt: "2026-12-03T08:00:00.000Z", seenBy: "yossi", decision: "" },
  { id: "i_c", section: "tenders", title: "t2", project: "Q", link: "", digestAt: "2026-12-01T06:00", seenAt: null, seenBy: "", decision: "relevant" },
];
const inf = handler({ infoItems: INFO });
const joeReq = (op, payload, extra) => req(Object.assign({ token: "tok-joe", source: "joe", op: op, idempotencyKey: "", payload: payload || {} }, extra || {}));
const allInfo = inf.handle(joeReq("listInfoItems", {}));
eq("listInfoItems ok", [allInfo.http, allInfo.body.code], [200, "ok"]);
eq("listInfoItems sorted by id", allInfo.body.items.map((x) => x.id), ["i_3080cb9decb72a6f", "i_a", "i_b", "i_c"]);
const kfar = allInfo.body.items[0];
eq("tender returns not_relevant", [kfar.decision, kfar.seenBy, kfar.seenAt], ["not_relevant", "yossi", "2026-12-02T08:00:00.000Z"]);
eq("full row fields", Object.keys(kfar), ["id", "section", "title", "project", "link", "deadline", "digestAt", "status", "note", "waitingOn", "followUp", "nudgedAt", "seenAt", "seenBy", "decision"]);
eq("internal fields not returned", [kfar.fileId, kfar.source], [undefined, undefined]);
eq("unseen seenAt is null", allInfo.body.items[1].seenAt, null);
eq("waiting fields", [allInfo.body.items[1].waitingOn, allInfo.body.items[1].followUp], ["Asaf", "2026-12-08"]);
eq("section filter", inf.handle(joeReq("listInfoItems", { section: "tenders" })).body.items.map((x) => x.id), ["i_3080cb9decb72a6f", "i_c"]);
eq("markedOnly: seen or decided", inf.handle(joeReq("listInfoItems", { markedOnly: true })).body.items.map((x) => x.id), ["i_3080cb9decb72a6f", "i_b", "i_c"]);
const ip1 = inf.handle(joeReq("listInfoItems", { limit: 2 }));
eq("page 1", [ip1.body.items.map((x) => x.id), ip1.body.nextCursor], [["i_3080cb9decb72a6f", "i_a"], "i_a"]);
const ip2 = inf.handle(joeReq("listInfoItems", { limit: 2, cursor: ip1.body.nextCursor }));
eq("page 2", [ip2.body.items.map((x) => x.id), ip2.body.nextCursor], [["i_b", "i_c"], null]);
eq("bad section", inf.handle(joeReq("listInfoItems", { section: "tasks" })).body.error, "section");
eq("bad markedOnly", inf.handle(joeReq("listInfoItems", { markedOnly: "yes" })).body.error, "markedOnly");
const slim = inf.handle(joeReq("listDigestMarks", { section: "tenders", markedOnly: true }));
eq("listDigestMarks slim fields", Object.keys(slim.body.items[0]), ["id", "section", "title", "link", "decision", "seenAt", "seenBy"]);
eq("listDigestMarks rows", slim.body.items.map((x) => [x.id, x.decision]), [["i_3080cb9decb72a6f", "not_relevant"], ["i_c", "relevant"]]);
eq("non-admin bot refused", inf.handle(req({ op: "listInfoItems", idempotencyKey: "", payload: {} })).http, 403);
eq("non-admin marks refused", inf.handle(req({ op: "listDigestMarks", idempotencyKey: "", payload: {} })).body.error, "admin only");
eq("bad token refused", inf.handle(joeReq("listInfoItems", {}, { token: "nope" })).http, 401);
eq("Yossi ID token refused", handler({ infoItems: INFO, verifyIdToken: () => "yossib@tskeng-il.co.il" }).handle({ idToken: "x", op: "listInfoItems", payload: {} }).http, 403);
eq("blocked before migration", handler({ infoItems: INFO, migrationDone: false }).handle(joeReq("listInfoItems", {})).body.code, "migration_pending");
inf.handle(joeReq("listInfoItems", {}, { idempotencyKey: "joe:info" }));
eq("no idempotency record for marks", Object.keys(inf.deps.idempotency).length, 0);
INFO[1].decision = "relevant";
eq("same key sees fresh marks", inf.handle(joeReq("listInfoItems", { section: "waiting" }, { idempotencyKey: "joe:info" })).body.items[0].decision, "relevant");
eq("read writes no task", Object.keys(inf.deps.tasks).length, 0);

console.log("");
console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
