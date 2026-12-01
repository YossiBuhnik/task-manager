// bridge/feeds.js — pure logic for the home page feeds (no Apps Script, no
// secrets). Used by tests in Node and by Feeds.gs (copied into the Apps
// Script project as FeedsLogic.gs so TMFeeds is a global).
//
// Bot digest files in the Drive folder are named <bot>-YYYY-MM-DD-HHMM.json
// and hold { bot, updatedAt, summary, items: [{ section, title, project,
// link, status, note?, deadline? }] }. Each item becomes one infoItems doc
// with a stable id, so a new digest never brings back what was marked seen.
(function (root) {
  "use strict";

  var SECTIONS = { info: 1, tenders: 1, waiting: 1 };
  var BOT_SOURCE = {
    michal: "michal-mail", ron: "ron-site", noga: "noga-tour", joe: "joe",
    ido: "ido", shaked: "shaked", "calendar-agent": "calendar-agent",
  };
  var NAME_RE = /^([a-z][a-z-]*?)-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.json$/;

  function fnv1aHex(s, seed) {
    var h = seed >>> 0;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    var hex = h.toString(16);
    while (hex.length < 8) hex = "0" + hex;
    return hex;
  }
  // 64-bit-ish stable id from two seeds.
  function hash64(s) { return fnv1aHex(s, 2166136261) + fnv1aHex(s, 3735928559); }

  // "michal-2026-12-01-0545.json" → { bot, source, stamp, iso } or null.
  // The time in the name is Israel local time; iso keeps it without a zone.
  function parseReportName(name) {
    var m = NAME_RE.exec(String(name || ""));
    if (!m) return null;
    var bot = m[1];
    return {
      bot: bot,
      source: BOT_SOURCE[bot] || "",
      stamp: m[2] + m[3] + m[4] + m[5] + m[6],
      iso: m[2] + "-" + m[3] + "-" + m[4] + "T" + m[5] + ":" + m[6],
    };
  }

  // files: [{ id, name }] → { bot: { id, name, stamp, source } } newest per bot.
  function latestPerBot(files) {
    var out = {};
    for (var i = 0; i < (files || []).length; i++) {
      var f = files[i];
      var p = parseReportName(f && f.name);
      if (!p) continue;
      if (!out[p.bot] || out[p.bot].stamp < p.stamp) {
        out[p.bot] = { id: f.id, name: f.name, stamp: p.stamp, source: p.source, iso: p.iso };
      }
    }
    return out;
  }

  function cleanStr(v, max) {
    if (v == null) return "";
    var s = String(v).replace(/\s+/g, " ").trim();
    return s.length > max ? s.slice(0, max) : s;
  }
  function httpsOrEmpty(v) {
    var s = cleanStr(v, 2000);
    return /^https:\/\/[^\s<>"']+$/.test(s) ? s : "";
  }
  function isoDateOrEmpty(v) {
    var s = cleanStr(v, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
  }

  // A Gmail link names one thread/message by the last path segment of its
  // hash (#inbox/ID, #all/ID, #label/x/ID, #search/q/ID). A search link with
  // no thread (#search/<query>) is named by its query. Other links: the URL
  // without query string. Account switches (authuser, u/0, u/1) and folder
  // names do not change the identity.
  function normalizeLink(link) {
    var s = httpsOrEmpty(link);
    if (!s) return "";
    var g = /^https:\/\/mail\.google\.com\/[^#]*#(.+)$/.exec(s);
    if (g) {
      var frag = g[1].split("?")[0];
      var segs = frag.split("/").filter(Boolean);
      var isQuery = segs[0] === "search" && segs.length === 2;
      var id = segs[segs.length - 1];
      if (!isQuery && id && /^[A-Za-z0-9_-]{8,}$/.test(id)) return "gmail:" + id;
      if (isQuery) {
        var q = segs[1];
        try { q = decodeURIComponent(q.replace(/\+/g, " ")); } catch (e) { /* keep raw */ }
        q = q.replace(/\s+/g, " ").trim();
        if (q) return "gmail-search:" + q;
      }
    }
    return s.split("#")[0].split("?")[0].replace(/\/+$/, "");
  }

  function itemId(item) {
    var key = normalizeLink(item && item.link);
    if (!key) {
      key = "t:" + [cleanStr(item && item.section, 20), cleanStr(item && item.project, 200), cleanStr(item && item.title, 500)].join("|");
    }
    return "i_" + hash64(key);
  }

  // Content fields that a newer digest may refresh. Never seenAt / seenBy /
  // decision / firstSeenInDigestAt: those belong to Yossi's marks.
  // Bump when item ids or fields change, so Feeds.gs re-imports the latest
  // digest even though its file was already imported.
  var IMPORT_VERSION = 2;

  var CONTENT_FIELDS = ["section", "title", "project", "link", "status", "note", "deadline", "source", "digestAt", "fileId"];

  // report: parsed JSON; file: { id, name } from latestPerBot; existing: { id: true }.
  // → { digest, creates: [doc], updates: [{ id, fields }], skipped }
  function planImport(report, file, existing, nowIso) {
    var parsed = parseReportName(file && file.name) || {};
    var bot = parsed.bot || cleanStr(report && report.bot, 40);
    var source = BOT_SOURCE[bot] || parsed.source || "";
    var digestAt = cleanStr(report && report.updatedAt, 40) || parsed.iso || nowIso;
    var items = (report && Array.isArray(report.items)) ? report.items : [];
    var counts = { info: 0, tenders: 0, waiting: 0 };
    var creates = [], updates = [], skipped = 0, seen = {};
    for (var i = 0; i < items.length; i++) {
      var it = items[i] || {};
      var section = cleanStr(it.section, 20);
      var title = cleanStr(it.title, 500);
      if (!SECTIONS[section] || !title) { skipped++; continue; }
      var id = itemId(it);
      if (seen[id]) { skipped++; continue; }
      seen[id] = 1;
      counts[section]++;
      var doc = {
        id: id, section: section, title: title,
        project: cleanStr(it.project, 200),
        link: httpsOrEmpty(it.link),
        status: cleanStr(it.status, 200),
        note: cleanStr(it.note, 1000),
        deadline: isoDateOrEmpty(it.deadline),
        source: source, digestAt: digestAt, fileId: (file && file.id) || "",
      };
      if (existing && existing[id]) {
        var fields = {};
        for (var k = 0; k < CONTENT_FIELDS.length; k++) fields[CONTENT_FIELDS[k]] = doc[CONTENT_FIELDS[k]];
        updates.push({ id: id, fields: fields });
      } else {
        doc.firstSeenInDigestAt = digestAt;
        doc.seenAt = null;
        doc.seenBy = "";
        doc.decision = "";
        creates.push(doc);
      }
    }
    return {
      digest: {
        bot: bot, source: source, updatedAt: digestAt,
        summary: cleanStr(report && report.summary, 2000),
        counts: counts, fileId: (file && file.id) || "", importedAt: nowIso, importVersion: IMPORT_VERSION,
      },
      creates: creates, updates: updates, skipped: skipped,
    };
  }

  // Log lines: counts only, never titles, links or summaries.
  function importLogLine(bot, plan) {
    return "digest " + bot + " created=" + plan.creates.length + " updated=" + plan.updates.length + " skipped=" + plan.skipped;
  }

  var api = {
    SECTIONS: SECTIONS, BOT_SOURCE: BOT_SOURCE, CONTENT_FIELDS: CONTENT_FIELDS, IMPORT_VERSION: IMPORT_VERSION,
    parseReportName: parseReportName, latestPerBot: latestPerBot,
    normalizeLink: normalizeLink, itemId: itemId, planImport: planImport, importLogLine: importLogLine,
  };
  root.TMFeeds = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
