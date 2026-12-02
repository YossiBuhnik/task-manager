// Home page pure helpers: day buckets, focus task, mail links, conflicts,
// and questions kept out of urgency lists.
// Run: node tests/home-logic.test.js
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(path.join(__dirname, "..", "data.js"), "utf8");
const sandbox = { window: {}, console, URL };
vm.runInNewContext(src, sandbox, { filename: "data.js" });
const TM = sandbox.window.TM;

let failed = 0;
let passed = 0;
function is(name, cond) {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("  FAIL " + name); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 2026-12-01 is a Tuesday.
const TUE = "2026-12-01";
const r = TM.dayRanges(TUE);
is("tomorrow is Wednesday", r.tomorrow === "2026-12-02");
is("week starts the day after tomorrow", r.weekFrom === "2026-12-03");
is("week ends on the coming Saturday", r.weekTo === "2026-12-05");

const FRI = "2026-12-04";
const rf = TM.dayRanges(FRI);
is("Friday: tomorrow is Saturday", rf.tomorrow === "2026-12-05");
is("Friday: week runs to the next Saturday", rf.weekFrom === "2026-12-06" && rf.weekTo === "2026-12-12");
is("month rollover", TM.addDaysISO("2026-12-31", 1) === "2027-01-01");

is("overdue goes to today", TM.dayBucketOf("2026-11-28", TUE) === "today");
is("today", TM.dayBucketOf(TUE, TUE) === "today");
is("tomorrow", TM.dayBucketOf("2026-12-02", TUE) === "tomorrow");
is("Saturday is week", TM.dayBucketOf("2026-12-05", TUE) === "week");
is("next Sunday is out", TM.dayBucketOf("2026-12-06", TUE) === null);
is("no due is out", TM.dayBucketOf("", TUE) === null);
is("bad date is out", TM.dayBucketOf("1/12/2026", TUE) === null);

const T = (id, extra) => Object.assign({ id, title: id, status: "todo", priority: "mid", due: "" }, extra);
const tasks = [
  T("a", { due: "2026-11-30" }),
  T("b", { due: TUE, time: "09:00" }),
  T("c", { due: TUE, time: "08:00" }),
  T("d", { due: "2026-12-02" }),
  T("e", { due: "2026-12-04" }),
  T("f", { due: TUE, status: "done" }),
  T("g", { due: TUE, awaitingReview: true }),
  T("h", { due: TUE, kind: "question" }),
  T("i", { due: "2026-12-09" }),
];
const b = TM.dayBuckets(tasks, TUE);
is("today has overdue + today, open and approved only", eq(b.today.map(t => t.id).sort(), ["a", "b", "c"]));
is("today sorted by due, then time", eq(b.today.map(t => t.id), ["a", "c", "b"]));
is("tomorrow bucket", eq(b.tomorrow.map(t => t.id), ["d"]));
is("week bucket", eq(b.week.map(t => t.id), ["e"]));

const f1 = TM.focusTaskOf([T("x", { due: TUE }), T("y", { due: "2026-12-03", focusDate: TUE })], TUE);
is("focusDate wins", f1 && f1.task.id === "y" && f1.marked === true);
const f2 = TM.focusTaskOf([T("x", { due: "2026-12-03" }), T("z", { due: "2026-11-29", priority: "high" }), T("w", { due: TUE })], TUE);
is("fallback: most urgent due by today", f2 && f2.task.id === "z" && f2.marked === false);
is("no candidate → null", TM.focusTaskOf([T("x", { due: "2026-12-09" })], TUE) === null);
is("question is never the focus", TM.focusTaskOf([T("q", { due: TUE, kind: "question" })], TUE) === null);
is("review-queue task is never the focus", TM.focusTaskOf([T("q", { due: TUE, awaitingReview: true })], TUE) === null);
is("firstStep from field", TM.firstStepOf({ firstStep: " call " }) === "call");
is("firstStep empty", TM.firstStepOf({ notes: "x" }) === "");

const g = TM.mailHref("https://mail.google.com/mail/u/0/#inbox/abc");
is("gmail gets authuser", g.includes("authuser=yossib%40tskeng-il.co.il") && g.endsWith("#inbox/abc"));
is("existing authuser kept", TM.mailHref("https://mail.google.com/mail/?authuser=x@y.z#all/1").includes("authuser=x%40y.z") || TM.mailHref("https://mail.google.com/mail/?authuser=x@y.z#all/1").includes("authuser=x@y.z"));
is("other https host unchanged", TM.mailHref("https://outlook.office.com/mail/1") === "https://outlook.office.com/mail/1");
is("http rejected", TM.mailHref("http://mail.google.com/x") === null);
is("javascript rejected", TM.mailHref("javascript:alert(1)") === null);
is("garbage rejected", TM.mailHref("not a url") === null && TM.mailHref(null) === null);

const ev = [
  { id: "1", start: "07:45", end: "08:15" },
  { id: "2", start: "12:00", end: "13:00" },
  { id: "3", start: "12:00", end: "12:30" },
  { id: "4", start: "12:30", end: "14:00" },
  { id: "5", start: "16:45", end: "17:30" },
  { id: "6", allDay: true },
];
const c = TM.findConflicts(ev);
is("one conflict group", c.length === 1);
is("group holds the three overlapping events", c[0] && eq(c[0].items.map(e => e.id), ["3", "2", "4"]) && c[0].start === "12:00");
is("touching events do not conflict", TM.findConflicts([{ start: "09:00", end: "10:00" }, { start: "10:00", end: "11:00" }]).length === 0);
is("no events → no conflicts", TM.findConflicts([]).length === 0);

const urg = TM.listByUrgency([T("t1", { due: TUE }), T("q1", { due: TUE, kind: "question" })]);
is("questions are out of urgency lists", eq(urg.map(t => t.id), ["t1"]));
is("isQuestion", TM.isQuestion({ kind: "question" }) && !TM.isQuestion({}) && !TM.isQuestion(null));
is("localISO", TM.localISO(new Date(2026, 11, 1)) === TUE);

// Digest waiting lines: same follow-up rule as bridge/feeds.js.
const FEEDS = require("../bridge/feeds.js");
for (const it of [{ section: "waiting", firstSeenInDigestAt: "2026-12-03T06:00" }, { section: "waiting", followUp: "2026-12-20" }, { section: "waiting", digestAt: "2026-12-06" }, { section: "info", digestAt: "2026-12-06" }])
  is("digestFollowUp matches the bridge: " + JSON.stringify(it), TM.digestFollowUp(it) === FEEDS.followUpOf(it));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
