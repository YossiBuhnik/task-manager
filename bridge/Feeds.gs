// Feeds.gs — home page feeds, in the same Apps Script project as the bridge.
// Also add bridge/feeds.js to the project as FeedsLogic.gs (TMFeeds global).
// Runs as Yossi (yossib@tskeng-il.co.il), who owns the Drive folder.
// Do not deploy until Yossi approves. This file does not contain secrets.
//
// Script Properties (placeholder names only — never commit real values):
//   DIGEST_FOLDER_ID   Drive folder with the bots' <bot>-YYYY-MM-DD-HHMM.json files
//   (FIREBASE_SA_JSON and FIREBASE_PROJECT_ID are shared with Code.gs)
//
// Writes only teams/main/digests/{bot} and teams/main/infoItems/{id}.
// Creates new items; on later digests refreshes content fields only.
// Never writes seenAt / seenBy / decision (Yossi's marks), never deletes.
// Logs counts only: no titles, links, summaries, tokens or the SA JSON.

var FEEDS_BATCH = 400;

// Time trigger (installFeedTriggers): every 15 minutes.
function importDigests() {
  var props = PropertiesService.getScriptProperties();
  var folderId = props.getProperty("DIGEST_FOLDER_ID");
  if (!folderId) { Logger.log("digest: missing DIGEST_FOLDER_ID"); return; }
  var files = [];
  var it = DriveApp.getFolderById(folderId).getFiles();
  while (it.hasNext()) {
    var f = it.next();
    files.push({ id: f.getId(), name: f.getName() });
  }
  var latest = TMFeeds.latestPerBot(files);
  var existing = null;
  var nowIso = new Date().toISOString();
  for (var bot in latest) {
    if (!Object.prototype.hasOwnProperty.call(latest, bot)) continue;
    var file = latest[bot];
    var current = firestoreGet_("teams/main/digests/" + bot);
    var cur = current ? fromFirestoreDoc_(current) : null;
    if (cur && cur.fileId === file.id && Number(cur.importVersion) === TMFeeds.IMPORT_VERSION) continue; // already imported
    var report;
    try {
      report = JSON.parse(DriveApp.getFileById(file.id).getBlob().getDataAsString("UTF-8"));
    } catch (e) {
      Logger.log("digest " + bot + ": unreadable file");
      continue;
    }
    if (!existing) existing = listIds_("teams/main/infoItems");
    var plan = TMFeeds.planImport(report, file, existing, nowIso);
    var writes = [];
    var i;
    for (i = 0; i < plan.creates.length; i++) {
      writes.push({
        update: { name: docName_("teams/main/infoItems/" + plan.creates[i].id), fields: toFirestoreFields_(plan.creates[i]) },
        currentDocument: { exists: false },
      });
      existing[plan.creates[i].id] = true;
    }
    for (i = 0; i < plan.updates.length; i++) {
      writes.push({
        update: { name: docName_("teams/main/infoItems/" + plan.updates[i].id), fields: toFirestoreFields_(plan.updates[i].fields) },
        updateMask: { fieldPaths: TMFeeds.CONTENT_FIELDS },
        currentDocument: { exists: true },
      });
    }
    writes.push({ update: { name: docName_("teams/main/digests/" + bot), fields: toFirestoreFields_(plan.digest) } });
    for (i = 0; i < writes.length; i += FEEDS_BATCH) firestoreCommit_(writes.slice(i, i + FEEDS_BATCH));
    Logger.log(TMFeeds.importLogLine(bot, plan));
  }
}

// { id: true } for every document in a collection (ids only).
function listIds_(rel) {
  var out = {};
  var pageToken = "";
  do {
    var url = "https://firestore.googleapis.com/v1/" + docName_(rel) + "?pageSize=300&mask.fieldPaths=id";
    if (pageToken) url += "&pageToken=" + encodeURIComponent(pageToken);
    var resp = UrlFetchApp.fetch(url, {
      method: "get",
      headers: { Authorization: "Bearer " + getAccessToken_() },
      muteHttpExceptions: true,
    });
    if (resp.getResponseCode() === 404) return out;
    if (resp.getResponseCode() >= 400) throw new Error("firestore list " + resp.getResponseCode());
    var body = JSON.parse(resp.getContentText() || "{}");
    var docs = body.documents || [];
    for (var i = 0; i < docs.length; i++) {
      var parts = String(docs[i].name).split("/");
      out[parts[parts.length - 1]] = true;
    }
    pageToken = body.nextPageToken || "";
  } while (pageToken);
  return out;
}

// Run once from the editor after approval: one 15-minute trigger.
function installFeedTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "importDigests") ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger("importDigests").timeBased().everyMinutes(15).create();
  Logger.log("installed importDigests every 15 minutes");
}
