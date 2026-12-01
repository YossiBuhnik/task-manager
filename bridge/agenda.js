// bridge/agenda.js — pure logic for the calendar snapshot (no Apps Script,
// no secrets). Used by tests in Node and by Agenda.gs (copied into the Apps
// Script project as AgendaLogic.gs so TMAgenda is a global).
//
// Input: Calendar API v3 events per calendar key. Output: one document per
// day for teams/main/agenda/{YYYY-MM-DD} ({ date, events, syncedAt }) and
// one document teams/main/agenda/_dates ({ items, syncedAt }) with
// birthdays in the next 14 days. Conflict detection stays in the client.
(function (root) {
  "use strict";

  var DATES_DOC = "_dates";
  var DEFAULT_CALENDARS = "tsk=primary,tasks=משימות";
  var TASK_ID_RE = /\bt_[A-Za-z0-9_-]{4,}\b/;

  function cleanStr(v, max) {
    if (v == null) return "";
    var s = String(v).replace(/\s+/g, " ").trim();
    return s.length > max ? s.slice(0, max) : s;
  }
  function httpsOrEmpty(v) {
    var s = cleanStr(v, 2000);
    return /^https:\/\/[^\s<>"']+$/.test(s) ? s : "";
  }

  // "tsk=primary, tasks=משימות" → [{ key: "tsk", ref: "primary" }, ...].
  // A ref with "@" or "primary" is a calendar id; anything else is a name.
  function parseCalendars(spec) {
    var out = [];
    var parts = String(spec || DEFAULT_CALENDARS).split(",");
    for (var i = 0; i < parts.length; i++) {
      var m = /^\s*([a-z][a-z0-9-]*)\s*=\s*(.+?)\s*$/.exec(parts[i]);
      if (m) out.push({ key: m[1], ref: m[2], isId: m[2] === "primary" || m[2].indexOf("@") >= 0 });
    }
    return out;
  }

  function addDays(iso, n) {
    var p = iso.split("-").map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return d.toISOString().slice(0, 10);
  }
  function daysFrom(today, count) {
    var out = [];
    for (var i = 0; i < count; i++) out.push(addDays(today, i));
    return out;
  }

  function isBirthday(ev, key) {
    return key === "birthdays" || ev.eventType === "birthday";
  }

  // local(dateTimeString) → { date: "YYYY-MM-DD", time: "HH:MM" } in Israel
  // time; Agenda.gs passes Utilities.formatDate, tests pass a fixed offset.
  // → { days: { iso: [event] }, dates: [item] }
  function buildAgenda(byKey, today, local, opts) {
    var dayCount = (opts && opts.days) || 8;
    var dateSpan = (opts && opts.dateSpan) || 15;
    var days = {}, dates = [], seen = {};
    var list = daysFrom(today, dayCount);
    for (var i = 0; i < list.length; i++) days[list[i]] = [];
    var lastDay = list[list.length - 1];
    var lastDate = addDays(today, dateSpan - 1);

    for (var key in byKey) {
      if (!Object.prototype.hasOwnProperty.call(byKey, key)) continue;
      var evs = byKey[key] || [];
      for (var j = 0; j < evs.length; j++) {
        var ev = evs[j] || {};
        if (ev.status === "cancelled" || !ev.start) continue;
        var uid = key + ":" + (ev.id || j);
        var title = cleanStr(ev.summary, 300) || "(ללא כותרת)";
        var link = httpsOrEmpty(ev.htmlLink);
        var allDay = !!ev.start.date;
        var startDate, endDate, startTime = "", endTime = "";
        if (allDay) {
          startDate = ev.start.date;
          endDate = ev.end && ev.end.date ? addDays(ev.end.date, -1) : startDate; // end.date is exclusive
          if (endDate < startDate) endDate = startDate;
        } else {
          var s = local(ev.start.dateTime), e = local((ev.end && ev.end.dateTime) || ev.start.dateTime);
          startDate = s.date; endDate = e.date; startTime = s.time; endTime = e.time;
          if (endDate > startDate && endTime === "00:00") { endDate = addDays(endDate, -1); endTime = "24:00"; }
        }

        if (isBirthday(ev, key)) {
          if (startDate >= today && startDate <= lastDate && !seen["d" + uid + startDate]) {
            seen["d" + uid + startDate] = 1;
            dates.push({ id: uid, date: startDate, name: title, note: "יום הולדת", htmlLink: link });
          }
          continue;
        }

        var taskMatch = TASK_ID_RE.exec(String(ev.description || "") + " " + String(ev.summary || ""));
        for (var d = startDate < today ? today : startDate; d <= endDate && d <= lastDay; d = addDays(d, 1)) {
          var item = {
            id: uid, calendarKey: key, title: title, allDay: allDay,
            start: allDay ? "" : (d === startDate ? startTime : "00:00"),
            end: allDay ? "" : (d === endDate ? endTime : "24:00"),
            location: cleanStr(ev.location, 60), htmlLink: link,
            taskId: taskMatch ? taskMatch[0] : "",
          };
          days[d].push(item);
        }
      }
    }
    for (var k in days) {
      days[k].sort(function (a, b) {
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
        return a.start < b.start ? -1 : a.start > b.start ? 1 : (a.title < b.title ? -1 : 1);
      });
    }
    dates.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return { days: days, dates: dates };
  }

  // Sync window: 06:00 to 22:00 Israel time.
  function inSyncWindow(hhmm) {
    return hhmm >= "06:00" && hhmm < "22:00";
  }

  function agendaLogLine(result, calendarsOk, calendarsFailed) {
    var n = 0;
    for (var k in result.days) n += result.days[k].length;
    return "agenda days=" + Object.keys(result.days).length + " events=" + n + " dates=" + result.dates.length
      + " calendars=" + calendarsOk + (calendarsFailed ? " failed=" + calendarsFailed : "");
  }

  var api = {
    DATES_DOC: DATES_DOC, DEFAULT_CALENDARS: DEFAULT_CALENDARS,
    parseCalendars: parseCalendars, addDays: addDays, buildAgenda: buildAgenda,
    inSyncWindow: inSyncWindow, agendaLogLine: agendaLogLine,
  };
  root.TMAgenda = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
