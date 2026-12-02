// Tests for bridge/feeds.js (digest import planning). Invented data only.
// Run: node tests/feeds.test.js
"use strict";

const F = require("../bridge/feeds.js");

let failed = 0;
let passed = 0;
function eq(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("  FAIL " + name + "\n       got:      " + a + "\n       expected: " + e); }
}
const is = (name, cond) => eq(name, !!cond, true);

console.log("file names");
eq("parse name", F.parseReportName("michal-2026-12-01-0545.json"), { bot: "michal", source: "michal-mail", stamp: "202612010545", iso: "2026-12-01T05:45" });
eq("unknown bot keeps name, empty source", F.parseReportName("zed-2026-12-01-0545.json").source, "");
eq("not a report", F.parseReportName("notes.txt"), null);
eq("bad stamp", F.parseReportName("michal-2026-12-1-545.json"), null);
const latest = F.latestPerBot([
  { id: "a", name: "michal-2026-11-30-1345.json" },
  { id: "b", name: "michal-2026-12-01-0545.json" },
  { id: "c", name: "ido-2026-11-23-2211.json" },
  { id: "d", name: "readme.md" },
]);
eq("newest per bot", [latest.michal.id, latest.ido.id, Object.keys(latest).length], ["b", "c", 2]);

console.log("stable ids");
const g1 = "https://mail.google.com/mail/u/0/#inbox/FMfcgzQabcdefgh123";
const g2 = "https://mail.google.com/mail/u/1/?authuser=x#all/FMfcgzQabcdefgh123";
eq("gmail thread normalized", F.normalizeLink(g1), "gmail:FMfcgzQabcdefgh123");
eq("same thread, other folder and account → same id", F.itemId({ link: g1 }), F.itemId({ link: g2 }));
is("different thread → different id", F.itemId({ link: g1 }) !== F.itemId({ link: g1.replace("123", "124") }));
eq("other https link drops query", F.normalizeLink("https://example.org/t/1?utm=x#frag"), "https://example.org/t/1");
const s1 = "https://mail.google.com/mail/?authuser=x#search/from%3Aa%40example.org%20subject%3A%22RFI-19%22";
const s2 = "https://mail.google.com/mail/?authuser=x#search/from%3Aa%40example.org%20subject%3A%22RFI-20%22";
eq("search link keyed by its query", F.normalizeLink(s1), 'gmail-search:from:a@example.org subject:"RFI-19"');
is("two search links → two ids", F.itemId({ link: s1 }) !== F.itemId({ link: s2 }));
eq("thread opened from a search keeps the thread id", F.normalizeLink("https://mail.google.com/mail/u/0/#search/rfi/FMfcgzQabcdefgh123"), "gmail:FMfcgzQabcdefgh123");
eq("search links in one digest are not duplicates", F.planImport({ items: [
  { section: "info", title: "A", link: s1 }, { section: "info", title: "B", link: s2 }] }, { id: "f", name: "michal-2026-12-01-1345.json" }, {}, "now").creates.length, 2);
eq("digest carries the import version", F.planImport({}, { id: "f", name: "michal-2026-12-01-1345.json" }, {}, "now").digest.importVersion, F.IMPORT_VERSION);
eq("http link ignored", F.normalizeLink("http://example.org/x"), "");
eq("no link → section|project|title", F.itemId({ section: "info", project: "P", title: "T" }), F.itemId({ section: "info", project: " P ", title: "T  " }));
is("ids look like i_ + 16 hex", /^i_[0-9a-f]{16}$/.test(F.itemId({ title: "x" })));

console.log("plan import");
const report = {
  bot: "michal", updatedAt: "2026-12-01T05:45", summary: "  סיכום   בדוי ",
  items: [
    { section: "info", title: "Item A", project: "P1", link: g1, status: "" },
    { section: "tenders", title: "Tender B", project: "Auth", link: "https://mail.google.com/mail/u/0/#inbox/FMfcgzQtender0001", status: "לאימות", deadline: "2026-12-10", note: "n" },
    { section: "waiting", title: "Wait C", project: "P2", link: "" },
    { section: "tasks", title: "ignored section" },
    { section: "info", title: "" },
    { section: "info", title: "dup of A", link: g2 },
    { section: "info", title: "bad link", link: "javascript:alert(1)" },
  ],
};
const file = { id: "file-1", name: "michal-2026-12-01-0545.json" };
const idA = F.itemId({ link: g1 });
const plan = F.planImport(report, file, { [idA]: true }, "2026-12-01T06:00:00Z");
eq("digest", [plan.digest.bot, plan.digest.source, plan.digest.updatedAt, plan.digest.summary, plan.digest.fileId], ["michal", "michal-mail", "2026-12-01T05:45", "סיכום בדוי", "file-1"]);
eq("counts by section", plan.digest.counts, { info: 2, tenders: 1, waiting: 1 });
eq("existing item is an update", plan.updates.map(u => u.id), [idA]);
is("update never touches seen marks", !("seenAt" in plan.updates[0].fields) && !("seenBy" in plan.updates[0].fields) && !("decision" in plan.updates[0].fields) && !("firstSeenInDigestAt" in plan.updates[0].fields));
eq("creates", plan.creates.map(c => c.title), ["Tender B", "Wait C", "bad link"]);
const tb = plan.creates[0];
eq("new item marks", [tb.seenAt, tb.seenBy, tb.decision, tb.firstSeenInDigestAt], [null, "", "", "2026-12-01T05:45"]);
eq("tender fields", [tb.deadline, tb.status, tb.note, tb.source], ["2026-12-10", "לאימות", "n", "michal-mail"]);
eq("bad link dropped", plan.creates[2].link, "");
eq("skipped: bad section, empty title, duplicate", plan.skipped, 3);
is("log line has counts only", F.importLogLine("michal", plan) === "digest michal created=3 updated=1 skipped=3");
eq("empty report", F.planImport({}, file, {}, "now").creates.length, 0);
eq("time from file name when missing", F.planImport({ items: [] }, file, {}, "now").digest.updatedAt, "2026-12-01T05:45");

console.log("waiting follow-up");
// 2026-12-03 is a Thursday.
eq("5 workdays skip Fri/Sat", F.addWorkdays("2026-12-03", 5), "2026-12-10");
eq("from a Sunday", F.addWorkdays("2026-12-06T05:45", 5), "2026-12-13");
eq("bad date", F.addWorkdays("x", 5), "");
const wp = F.planImport({ items: [
  { section: "waiting", title: "ממתין לתוכנית", project: "פרויקט א", followUp: "2026-12-08", waitingOn: "דנה", link: "https://mail.google.com/mail/u/0/#inbox/AAAAAAAAAA" },
  { section: "info", title: "לידיעה", followUp: "2026-12-08", waitingOn: "x" },
] }, { id: "f", name: "joe-2026-12-03-0600.json" }, {}, "now");
eq("waiting keeps followUp and waitingOn", [wp.creates[0].followUp, wp.creates[0].waitingOn], ["2026-12-08", "דנה"]);
eq("info drops them", [wp.creates[1].followUp, wp.creates[1].waitingOn], ["", ""]);
is("followUp is refreshed on update", F.CONTENT_FIELDS.includes("followUp") && F.CONTENT_FIELDS.includes("waitingOn"));
eq("explicit followUp wins", F.followUpOf({ section: "waiting", followUp: "2026-12-08", firstSeenInDigestAt: "2026-12-01T05:45" }), "2026-12-08");
eq("default: 5 workdays after first seen", F.followUpOf({ section: "waiting", followUp: "", firstSeenInDigestAt: "2026-12-03T06:00" }), "2026-12-10");
eq("not for info", F.followUpOf({ section: "info", firstSeenInDigestAt: "2026-12-03T06:00" }), "");

const state = { cities: [
  { id: "c1", areaId: "a1", projects: [{ id: "p1", name: "פרויקט א" }, { id: "p2", name: "גשר הנחל - שלב ב" }] },
  { id: "c2", areaId: "a2", projects: [{ id: "p3", name: "פרויקט ב" }] },
] };
eq("project exact", F.findProject(state, "פרויקט א"), { projectId: "p1", cityId: "c1", areaId: "a1" });
eq("project loose unique", F.findProject(state, "גשר הנחל").projectId, "p2");
eq("project ambiguous", F.findProject(state, "פרויקט"), null);
eq("project unknown", F.findProject(state, "אין כזה"), null);

const line = { id: "i_1", section: "waiting", title: "ממתין לתוכנית", project: "פרויקט א", link: "https://mail.google.com/mail/u/0/#inbox/AAAAAAAAAA", waitingOn: "דנה", followUp: "", firstSeenInDigestAt: "2026-12-03T06:00", seenAt: null };
eq("before the date: nothing", F.planNudges([line], state, "2026-12-09").tasks.length, 0);
const np = F.planNudges([line], state, "2026-12-10");
eq("on the date: one task", np.tasks.length, 1);
const t = np.tasks[0];
eq("task title", t.title, "לנדנד לדנה: ממתין לתוכנית");
eq("task place, due, board", [t.projectId, t.cityId, t.areaId, t.due, t.awaitingReview, t.status], ["p1", "c1", "a1", "2026-12-10", false, "todo"]);
eq("task keeps the link", t.emails, [{ title: "ממתין לתוכנית", url: line.link }]);
eq("line is marked", np.marks, [{ id: "i_1", fields: { nudgedAt: "2026-12-10", nudgeTaskId: t.id } }]);
is("task id is fixed per link + title", t.id === F.nudgeTaskId({ ...line, id: "other" }) && t.id !== F.nudgeTaskId({ ...line, title: "אחר" }) && /^t_nudge_[0-9a-f]{16}$/.test(t.id));
eq("already nudged: nothing", F.planNudges([{ ...line, nudgedAt: "2026-12-10" }], state, "2026-12-20").tasks.length, 0);
eq("seen (answer came): nothing", F.planNudges([{ ...line, seenAt: "2026-12-05" }], state, "2026-12-20").tasks.length, 0);
eq("no waitingOn", F.planNudges([{ ...line, waitingOn: "" }], state, "2026-12-10").tasks[0].title, "לנדנד: ממתין לתוכנית");
const um = F.planNudges([{ ...line, project: "אין כזה" }], state, "2026-12-10");
eq("unknown project: counted, no task", [um.tasks.length, um.unmatched], [0, 1]);
eq("info lines never nudge", F.planNudges([{ ...line, section: "info" }], state, "2026-12-20").tasks.length, 0);

console.log("");
console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
