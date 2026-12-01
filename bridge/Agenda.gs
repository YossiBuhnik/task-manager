// Agenda.gs — calendar snapshot for the home page, in the same Apps Script
// project as the bridge. Also add bridge/agenda.js to the project as
// AgendaLogic.gs (TMAgenda global), and turn on the advanced service
// "Google Calendar API" (Services → Calendar, identifier Calendar).
// Runs as Yossi (yossib@tskeng-il.co.il). No secrets in this file.
//
// Script Properties (optional):
//   AGENDA_CALENDARS   key=calendar list, default "tsk=primary,tasks=משימות".
//                      A value with "@" or "primary" is a calendar id,
//                      anything else is a calendar name.
//   (FIREBASE_SA_JSON and FIREBASE_PROJECT_ID are shared with Code.gs)
//
// Writes only teams/main/agenda/{YYYY-MM-DD} (today and 7 days ahead, whole
// document each time, so removed events disappear) and teams/main/agenda/_dates
// (birthdays in the next 14 days). Never touches tasks. Logs counts only.

var AGENDA_TZ = "Asia/Jerusalem";

// Time trigger (installAgendaTrigger): every 15 minutes; works 06:00–22:00.
function syncAgenda(force) {
  var now = new Date();
  if (force !== true && !TMAgenda.inSyncWindow(Utilities.formatDate(now, AGENDA_TZ, "HH:mm"))) return;
  var today = Utilities.formatDate(now, AGENDA_TZ, "yyyy-MM-dd");
  var cals = TMAgenda.parseCalendars(PropertiesService.getScriptProperties().getProperty("AGENDA_CALENDARS"));
  var timeMin = new Date(now.getTime() - 36 * 3600 * 1000).toISOString();   // covers events that started yesterday
  var timeMax = new Date(now.getTime() + 16 * 24 * 3600 * 1000).toISOString();
  var byKey = {}, ok = 0, failed = 0;
  for (var i = 0; i < cals.length; i++) {
    try {
      var id = cals[i].isId ? cals[i].ref : resolveCalendarId_(cals[i].ref);
      if (!id) { failed++; Logger.log("agenda: calendar not found for key " + cals[i].key); continue; }
      byKey[cals[i].key] = listEvents_(id, timeMin, timeMax);
      ok++;
    } catch (e) {
      failed++;
      Logger.log("agenda: calendar " + cals[i].key + " failed");
    }
  }
  var local = function (dt) {
    var d = new Date(dt);
    return { date: Utilities.formatDate(d, AGENDA_TZ, "yyyy-MM-dd"), time: Utilities.formatDate(d, AGENDA_TZ, "HH:mm") };
  };
  var result = TMAgenda.buildAgenda(byKey, today, local);
  var syncedAt = now.toISOString();
  var writes = [];
  for (var day in result.days) {
    if (!Object.prototype.hasOwnProperty.call(result.days, day)) continue;
    writes.push({ update: { name: docName_("teams/main/agenda/" + day), fields: toFirestoreFields_({ date: day, events: result.days[day], syncedAt: syncedAt }) } });
  }
  writes.push({ update: { name: docName_("teams/main/agenda/" + TMAgenda.DATES_DOC), fields: toFirestoreFields_({ items: result.dates, syncedAt: syncedAt }) } });
  if (ok === 0) { Logger.log("agenda: no calendar readable, nothing written"); return; }
  firestoreCommit_(writes);
  Logger.log(TMAgenda.agendaLogLine(result, ok, failed));
}

function resolveCalendarId_(name) {
  var list = CalendarApp.getCalendarsByName(name);
  return list && list.length ? list[0].getId() : "";
}

function listEvents_(calendarId, timeMin, timeMax) {
  var out = [], pageToken;
  do {
    var resp = Calendar.Events.list(calendarId, {
      timeMin: timeMin, timeMax: timeMax, singleEvents: true, orderBy: "startTime",
      maxResults: 250, pageToken: pageToken,
    });
    var items = resp.items || [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      out.push({
        id: it.id, status: it.status, summary: it.summary, description: it.description,
        location: it.location, htmlLink: it.htmlLink, eventType: it.eventType,
        start: it.start, end: it.end,
      });
    }
    pageToken = resp.nextPageToken;
  } while (pageToken);
  return out;
}

// Run once from the editor: syncs now (ignores the hour window) and shows
// the counts in the log.
function syncAgendaNow() {
  syncAgenda(true);
}

// Run once from the editor after approval: one 15-minute trigger.
function installAgendaTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "syncAgenda") ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger("syncAgenda").timeBased().everyMinutes(15).create();
  Logger.log("installed syncAgenda every 15 minutes");
}
