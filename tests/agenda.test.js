// Tests for bridge/agenda.js (calendar snapshot). Invented data only.
// Run: node tests/agenda.test.js
"use strict";

const A = require("../bridge/agenda.js");

let failed = 0, passed = 0;
function eq(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("  FAIL " + name + "\n       got:      " + a + "\n       expected: " + e); }
}
const is = (name, cond) => eq(name, !!cond, true);

// Fixed +02:00 offset stands in for Israel time in these tests.
const local = (dt) => {
  const d = new Date(new Date(dt).getTime() + 2 * 3600 * 1000);
  return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) };
};
const T = (date, hhmm) => `${date}T${hhmm}:00+02:00`;

console.log("calendar list");
eq("default list", A.parseCalendars(""), [{ key: "tsk", ref: "primary", isId: true }, { key: "tasks", ref: "משימות", isId: false }]);
eq("id with @", A.parseCalendars("x=abc@group.calendar.google.com")[0].isId, true);
eq("bad parts ignored", A.parseCalendars("nonsense, ok=Name").map(c => c.key), ["ok"]);

console.log("days");
const today = "2026-12-01";
const byKey = {
  tsk: [
    { id: "a", summary: "Morning meeting", start: { dateTime: T(today, "09:00") }, end: { dateTime: T(today, "10:30") }, location: "Site office", htmlLink: "https://www.google.com/calendar/event?eid=a" },
    { id: "b", summary: "Overlap", start: { dateTime: T(today, "10:00") }, end: { dateTime: T(today, "11:00") } },
    { id: "c", summary: "Gone", status: "cancelled", start: { dateTime: T(today, "12:00") }, end: { dateTime: T(today, "13:00") } },
    { id: "d", summary: "Conference", start: { date: "2026-12-02" }, end: { date: "2026-12-04" } },
    { id: "e", summary: "Night shift", start: { dateTime: T(today, "22:00") }, end: { dateTime: T("2026-12-02", "02:00") } },
    { id: "f", summary: "Far away", start: { dateTime: T("2026-12-20", "09:00") }, end: { dateTime: T("2026-12-20", "10:00") } },
    { id: "g", summary: "Bad link", htmlLink: "javascript:x", start: { dateTime: T(today, "15:00") }, end: { dateTime: T(today, "16:00") } },
    { id: "h", summary: "Dana", eventType: "birthday", start: { date: "2026-12-05" }, end: { date: "2026-12-06" } },
  ],
  tasks: [
    { id: "k", summary: "Write report", description: "task t_abc123xyz from the board", start: { dateTime: T(today, "13:00") }, end: { dateTime: T(today, "14:00") } },
  ],
  birthdays: [
    { id: "m", summary: "Noam", start: { date: "2026-12-12" }, end: { date: "2026-12-13" } },
    { id: "n", summary: "Too late", start: { date: "2026-12-20" }, end: { date: "2026-12-21" } },
  ],
};
const r = A.buildAgenda(byKey, today, local);
eq("8 day docs, today first", [Object.keys(r.days).length, Object.keys(r.days)[0], Object.keys(r.days)[7]], [8, today, "2026-12-08"]);
eq("today sorted by time, cancelled dropped", r.days[today].map(e => e.title), ["Morning meeting", "Overlap", "Write report", "Bad link", "Night shift"]);
const m = r.days[today][0];
eq("event fields", [m.id, m.calendarKey, m.start, m.end, m.allDay, m.location, m.htmlLink, m.taskId],
  ["tsk:a", "tsk", "09:00", "10:30", false, "Site office", "https://www.google.com/calendar/event?eid=a", ""]);
eq("task id from description", r.days[today][2].taskId, "t_abc123xyz");
eq("non-https link dropped", r.days[today][3].htmlLink, "");
eq("event past midnight ends at 24:00 today", r.days[today][4].end, "24:00");
eq("and continues next day from 00:00", r.days["2026-12-02"].filter(e => e.title === "Night shift").map(e => [e.start, e.end]), [["00:00", "02:00"]]);
eq("all-day spans its days (end exclusive)", ["2026-12-02", "2026-12-03", "2026-12-04"].map(d => r.days[d].some(e => e.title === "Conference")), [true, true, false]);
is("all-day comes first", r.days["2026-12-02"][0].allDay);
is("events beyond 8 days left out", !Object.values(r.days).some(l => l.some(e => e.title === "Far away")));
is("birthdays not in the day lists", !Object.values(r.days).some(l => l.some(e => e.title === "Dana")));
is("empty days are empty arrays", Array.isArray(r.days["2026-12-08"]) && r.days["2026-12-08"].length === 0);

console.log("personal dates");
eq("birthdays within 14 days, sorted", r.dates.map(d => [d.date, d.name]), [["2026-12-05", "Dana"], ["2026-12-12", "Noam"]]);
eq("date item fields", Object.keys(r.dates[0]), ["id", "date", "name", "note", "htmlLink"]);

console.log("window and log");
eq("sync window", ["05:59", "06:00", "21:59", "22:00"].map(A.inSyncWindow), [false, true, true, false]);
const line = A.agendaLogLine(r, 3, 0);
eq("log line counts only", line, "agenda days=8 events=" + Object.values(r.days).reduce((s, l) => s + l.length, 0) + " dates=2 calendars=3");
is("log line has no titles", !/Morning|Dana/.test(line));

console.log("");
console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
