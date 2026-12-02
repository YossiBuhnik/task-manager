// data.js — seed data, standard task templates, pure helpers
// Loaded as a plain <script>, exposes globals: TM (namespace)

(function () {
  const STANDARD_TASKS = [
    "סיור בשטח לבד",
    "סיור עם נציגי העירייה הרלוונטים",
    "פתיחת בקשה לתיאום הנדסי",
    "הסדרי תנועה",
    'בניית לו"ז',
    "קבלת/בניית אומדנים לפרויקט",
    "סיור עם הקבלן בשטח",
    "קידום רישיון",
    'בקשה לפתיחת פק"ע',
    "הוצאת צו התחלת עבודה",
  ];

  const STATUSES = [
    { key: "todo",  label: "לא התחיל",  weight: 0,   pill: "pill-todo" },
    { key: "doing", label: "בתהליך",    weight: 0.5, pill: "pill-doing" },
    { key: "done",  label: "הושלם",     weight: 1,   pill: "pill-done" },
  ];
  const STATUS_BY_KEY = Object.fromEntries(STATUSES.map(s => [s.key, s]));

  const PRIORITIES = [
    { key: "high", label: "גבוהה",  cls: "prio-high" },
    { key: "mid",  label: "בינונית", cls: "prio-mid"  },
    { key: "low",  label: "נמוכה",   cls: "prio-low"  },
  ];
  const PRIORITY_BY_KEY = Object.fromEntries(PRIORITIES.map(p => [p.key, p]));

  // ─── task-board contract (PR0, additive) ───────────────────
  const APP_NAME = "מנהל המשימות";
  const STATUS = Object.freeze({ TODO: "todo", DOING: "doing", DONE: "done" });
  const PRIORITY = Object.freeze({ HIGH: "high", MID: "mid", LOW: "low" });
  const DURATION = Object.freeze({ MIN: 1, MAX: 14400 });
  const DURATION_UNITS = Object.freeze(["min", "hour", "day"]);
  const SOURCES = [
    { key: "michal-mail", label: "מיכל · מייל" },
    { key: "ron-site",    label: "רון · פיקוח" },
    { key: "noga-tour",   label: "נגה · סיור" },
    { key: "joe",         label: "ג'ו · סגירת יום" },
    { key: "ido",         label: "עידו · פיתוח" },
    { key: "shaked",      label: "שקד · ראש מטה" },
    { key: "calendar-agent", label: "יומן · סוכן" },
    { key: "yossi",       label: "יוסי · האפליקציה" },
    { key: "",            label: "ידני / לא ידוע" },
  ];
  const SOURCE_BY_KEY = Object.fromEntries(SOURCES.map(s => [s.key, s]));
  const BOT_SOURCES = Object.freeze(["michal-mail", "ron-site", "noga-tour", "joe", "ido", "shaked", "calendar-agent"]);

  // ─── id helper ──────────────────────────────────────────────
  const uid = (p = "id") =>
    p + "_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

  // ─── date helpers ───────────────────────────────────────────
  const toDateInput = (d) => {
    if (!d) return "";
    const dt = new Date(d);
    if (isNaN(dt)) return "";
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const day = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const formatHeDate = (d) => {
    if (!d) return "";
    const dt = new Date(d);
    if (isNaN(dt)) return "";
    return dt.toLocaleDateString("he-IL", { day: "numeric", month: "short", year: "numeric" });
  };

  const daysUntil = (d) => {
    if (!d) return null;
    const dt = new Date(d);
    if (isNaN(dt)) return null;
    const today = new Date();
    today.setHours(0,0,0,0);
    dt.setHours(0,0,0,0);
    return Math.round((dt - today) / 86400000);
  };

  // ─── recurring tasks ────────────────────────────────────────
  // task.recur = { freq: "day" | "week" | "month" | "year", interval: N,
  //                weekday: 0–6 (week), month: 0–11 (year), monthDay: 1–31 or -1 = last day }
  // A recurring task stays one task: completing it moves its due date to the next
  // occurrence and resets it to "todo" (see rollTask); lastDone keeps the date.
  const WEEKDAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי",
                  "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];

  const parseDay = (s) => {                       // "YYYY-MM-DD" → local midnight
    const [y, m, d] = String(s).split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const todayDate = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  // Day `md` of month m (overflowing m rolls into the next year); -1 or a day the
  // month doesn't have → its last day.
  const monthDate = (y, m, md) => {
    const last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, md === -1 ? last : Math.min(md, last));
  };

  const firstOnOrAfter = (r, start) => {
    const d = new Date(start);
    if (r.freq === "week") {
      d.setDate(d.getDate() + ((r.weekday - d.getDay() + 7) % 7));
      return d;
    }
    if (r.freq === "month") {
      const c = monthDate(d.getFullYear(), d.getMonth(), r.monthDay);
      return c >= d ? c : monthDate(d.getFullYear(), d.getMonth() + 1, r.monthDay);
    }
    if (r.freq === "year") {
      const c = monthDate(d.getFullYear(), r.month, r.monthDay);
      return c >= d ? c : monthDate(d.getFullYear() + 1, r.month, r.monthDay);
    }
    return d;
  };
  const stepOccurrence = (r, d) => {
    const n = Math.max(1, Number(r.interval) || 1);
    if (r.freq === "week")  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n);
    if (r.freq === "month") return monthDate(d.getFullYear(), d.getMonth() + n, r.monthDay);
    if (r.freq === "year")  return monthDate(d.getFullYear() + n, r.month, r.monthDay);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  };

  // The first date on or after `start` that fits the rule — used when a rule is set.
  const firstRecurDue = (r, start = todayDate()) => toDateInput(firstOnOrAfter(r, start));
  // The occurrence after this one: later than both the current due date and today,
  // counted from the current due date so "every 2 weeks" keeps its rhythm.
  const nextRecurDue = (r, due) => {
    const today = todayDate();
    const cur = due ? parseDay(due) : today;
    const floor = cur > today ? cur : today;
    let d = firstOnOrAfter(r, cur);
    for (let i = 0; d <= floor && i < 5000; i++) d = stepOccurrence(r, d);
    return toDateInput(d);
  };

  // Rule fields that follow the due date (weekday / day of month / month).
  const recurFromDue = (r, due) => {
    if (!r || !due) return r;
    const d = parseDay(due);
    const isLast = d.getDate() === new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const monthDay = r.monthDay === -1 && isLast ? -1 : d.getDate();
    if (r.freq === "week")  return { ...r, weekday: d.getDay() };
    if (r.freq === "month") return { ...r, monthDay };
    if (r.freq === "year")  return { ...r, month: d.getMonth(), monthDay };
    return r;
  };

  const recurLabel = (r) => {
    if (!r) return "";
    const n = Math.max(1, Number(r.interval) || 1);
    const day = r.monthDay === -1 ? "ביום האחרון בחודש" : `ב-${r.monthDay} לחודש`;
    if (r.freq === "day")   return n === 1 ? "כל יום" : `כל ${n} ימים`;
    if (r.freq === "week")  return `${n === 1 ? "כל שבוע" : n === 2 ? "כל שבועיים" : `כל ${n} שבועות`} ביום ${WEEKDAYS[r.weekday]}`;
    if (r.freq === "month") return `${n === 1 ? "כל חודש" : n === 2 ? "כל חודשיים" : `כל ${n} חודשים`} ${day}`;
    if (r.freq === "year")  return `${n === 1 ? "כל שנה" : `כל ${n} שנים`} ${r.monthDay === -1 ? "ביום האחרון של" : `ב-${r.monthDay} ב`}${MONTHS[r.month]}`;
    return "";
  };

  // Board card toggle: open (todo or doing) becomes done, done becomes todo.
  const quickDoneStatus = (status) => (status === "done" ? "todo" : "done");

  // Completing a recurring task rolls it to its next occurrence.
  const rollTask = (task) => (task.recur && task.status === "done")
    ? { ...task, status: "todo", due: nextRecurDue(task.recur, task.due), lastDone: toDateInput(new Date()) }
    : task;
  // Same over the whole data tree (tasks may be completed outside the app, e.g. by
  // the Apps Script bridge). Returns the same object when nothing changed.
  const rollAllRecurring = (data) => {
    let changed = false;
    const cities = (data.cities || []).map(c => {
      let cChanged = false;
      const projects = (c.projects || []).map(p => {
        if (!p.tasks.some(t => t.recur && t.status === "done")) return p;
        cChanged = true;
        return { ...p, tasks: p.tasks.map(rollTask) };
      });
      if (!cChanged) return c;
      changed = true;
      return { ...c, projects };
    });
    return changed ? { ...data, cities } : data;
  };

  // RRULE for the Google Calendar link
  const recurRRule = (r) => {
    if (!r) return "";
    const n = Math.max(1, Number(r.interval) || 1);
    const BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
    const parts = {
      day:   ["FREQ=DAILY"],
      week:  ["FREQ=WEEKLY", `BYDAY=${BYDAY[r.weekday]}`],
      month: ["FREQ=MONTHLY", `BYMONTHDAY=${r.monthDay}`],
      year:  ["FREQ=YEARLY", `BYMONTH=${r.month + 1}`, `BYMONTHDAY=${r.monthDay}`],
    }[r.freq];
    if (!parts) return "";
    if (n > 1) parts.push(`INTERVAL=${n}`);
    return "RRULE:" + parts.join(";");
  };

  // ─── task dependencies (within one project) ────────────────
  // task.dependsOn = [taskId, …] — tasks that must be done first.
  const depsOf = (task, byId) => (task.dependsOn || []).filter(id => byId.has(id) && id !== task.id);
  const indexTasks = (tasks) => new Map(tasks.map(t => [t.id, t]));

  // Open prerequisites still holding this task back.
  const blockersOf = (task, tasks) => {
    const byId = indexTasks(tasks);
    return depsOf(task, byId).map(id => byId.get(id)).filter(t => t.status !== "done");
  };
  // "done" | "doing" | "ready" (nothing blocking) | "blocked"
  const taskState = (task, tasks) => {
    if (task.status === "done") return "done";
    if (blockersOf(task, tasks).length) return "blocked";
    return task.status === "doing" ? "doing" : "ready";
  };
  // Would making `taskId` depend on `depId` close a loop? (depId already depends on taskId)
  const wouldCycle = (tasks, taskId, depId) => {
    if (taskId === depId) return true;
    const byId = indexTasks(tasks);
    const seen = new Set();
    const stack = [depId];
    while (stack.length) {
      const id = stack.pop();
      if (id === taskId) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      const t = byId.get(id);
      if (t) stack.push(...depsOf(t, byId));
    }
    return false;
  };

  // Layout for the task map: columns by stage (longest chain of prerequisites),
  // ordered to keep lines from crossing; tasks with no links at all go aside.
  const dependencyLayout = (tasks) => {
    const byId = indexTasks(tasks);
    const edges = [];
    const linked = new Set();
    tasks.forEach(t => depsOf(t, byId).forEach(d => {
      edges.push({ from: d, to: t.id });
      linked.add(d); linked.add(t.id);
    }));
    const level = new Map();
    const levelOf = (t, trail = new Set()) => {
      if (level.has(t.id)) return level.get(t.id);
      if (trail.has(t.id)) return 0;                     // cycle guard for bad data
      trail.add(t.id);
      const deps = depsOf(t, byId);
      const lv = deps.length ? 1 + Math.max(...deps.map(d => levelOf(byId.get(d), trail))) : 0;
      level.set(t.id, lv);
      return lv;
    };
    const graphTasks = tasks.filter(t => linked.has(t.id));
    graphTasks.forEach(t => levelOf(t));
    const columns = [];
    graphTasks.forEach(t => (columns[level.get(t.id)] ||= []).push(t.id));
    // Barycenter passes: sit each task near the tasks it connects to.
    const order = new Map();
    const reindex = () => columns.forEach(col => col.forEach((id, i) => order.set(id, i)));
    reindex();
    const parentsOf = (id) => edges.filter(e => e.to === id).map(e => e.from);
    const childrenOf = (id) => edges.filter(e => e.from === id).map(e => e.to);
    const avg = (ids, fallback) => ids.length ? ids.reduce((s, x) => s + order.get(x), 0) / ids.length : fallback;
    for (let pass = 0; pass < 4; pass++) {
      for (let c = 1; c < columns.length; c++) {
        columns[c].sort((a, b) => avg(parentsOf(a), order.get(a)) - avg(parentsOf(b), order.get(b)));
        reindex();
      }
      for (let c = columns.length - 2; c >= 0; c--) {
        columns[c].sort((a, b) => avg(childrenOf(a), order.get(a)) - avg(childrenOf(b), order.get(b)));
        reindex();
      }
    }
    return { columns, edges, isolated: tasks.filter(t => !linked.has(t.id)).map(t => t.id) };
  };

  // ─── progress (weighted) ────────────────────────────────────
  const taskProgress = (task) => (STATUS_BY_KEY[task.status]?.weight ?? 0) * 100;
  const tasksProgress = (tasks) => {
    if (!tasks || tasks.length === 0) return 0;
    const sum = tasks.reduce((a, t) => a + (STATUS_BY_KEY[t.status]?.weight ?? 0), 0);
    return Math.round((sum / tasks.length) * 100);
  };

  // ─── Google Calendar URL (no API key needed) ────────────────
  const calendarUrl = (task, projectName, cityName) => {
    if (!task.due) return null;
    const dt = new Date(task.due);
    if (isNaN(dt)) return null;

    const pad = (n) => String(n).padStart(2, "0");
    const fmtDay = (d) =>
      `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    const fmtTimed = (d) =>
      `${fmtDay(d)}T${pad(d.getHours())}${pad(d.getMinutes())}00`;

    let dates;
    const hasTime = !!task.time && /^\d{1,2}:\d{2}$/.test(task.time);
    if (hasTime) {
      const [hh, mm] = task.time.split(":").map(Number);
      const start = new Date(dt);
      start.setHours(hh, mm, 0, 0);
      const dur = Math.max(5, Math.min(720, Number(task.duration) || 60));
      const end = new Date(start.getTime() + dur * 60000);
      dates = `${fmtTimed(start)}/${fmtTimed(end)}`;
    } else {
      const next = new Date(dt); next.setDate(next.getDate() + 1);
      dates = `${fmtDay(dt)}/${fmtDay(next)}`;
    }

    const title = task.title;
    const details = [
      cityName ? `תחום: ${cityName}` : "",
      projectName ? `פרויקט: ${projectName}` : "",
      task.assignee ? `אחראי: ${task.assignee}` : "",
      task.priority ? `עדיפות: ${PRIORITY_BY_KEY[task.priority]?.label || ""}` : "",
      task.notes ? `\n${task.notes}` : "",
    ].filter(Boolean).join("\n");

    const params = new URLSearchParams({
      action: "TEMPLATE",
      text: title,
      dates,
      details,
      ctz: "Asia/Jerusalem",
    });
    const rrule = recurRRule(task.recur);
    if (rrule) params.set("recur", rrule);
    const participants = (task.participants || "").trim();
    if (participants) params.set("add", participants.replace(/\s+/g, ""));
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  };

  // ─── seed data ──────────────────────────────────────────────
  const today = new Date();
  const offset = (days) => { const d = new Date(today); d.setDate(d.getDate() + days); return toDateInput(d); };

  const mkTask = (title, status, due, assignee, priority, notes = "") => ({
    id: uid("t"),
    title, status, due, assignee, priority, notes,
  });

  // Local demo inbox only. resetSeed refuses to write this when signed in.
  const demoBot = (title, source, durationMin, durationMax, durationUnit, priority) => ({
    ...mkTask(title, "todo", offset(3), "", priority),
    source,
    awaitingReview: true,
    createdBy: source,
    durationMin,
    durationMax,
    durationUnit,
    duration: durationMin,
  });

  // How the standard tasks depend on each other (index → prerequisite indexes)
  // and where they sit on the task map — both copied from Yossi's reference
  // project "123" (15.10.2026).
  const STANDARD_DEPS = {
    1: [0],             // סיור עם נציגי העירייה ← סיור בשטח
    2: [1, 0],          // תיאום הנדסי ← סיור עם העירייה, סיור בשטח
    3: [1],             // הסדרי תנועה ← סיור עם העירייה
    4: [0],             // בניית לו"ז ← סיור בשטח
    5: [0, 4, 3, 6],    // אומדנים ← סיור בשטח, לו"ז, הסדרי תנועה, סיור עם הקבלן
    6: [0],             // סיור עם הקבלן ← סיור בשטח
    7: [3],             // קידום רישיון ← הסדרי תנועה
    8: [3, 5],          // פק"ע ← הסדרי תנועה, אומדנים
    9: [7, 2, 8],       // צו התחלת עבודה ← רישיון, תיאום הנדסי, פק"ע
  };
  const STANDARD_POS = [
    { x: 492, y: 16 }, { x: 205, y: 121 }, { x: 25, y: 359 }, { x: 464, y: 254 }, { x: 991, y: 126 },
    { x: 784, y: 315 }, { x: 577, y: 142 }, { x: 259, y: 369 }, { x: 535, y: 438 }, { x: 418, y: 620 },
  ];
  // Link (and place on the map) whichever standard tasks are present in a list,
  // matched by title. Other tasks are left as they are.
  const linkStandardTasks = (tasks) => {
    const idOfStd = (i) => tasks.find(t => t.title === STANDARD_TASKS[i])?.id;
    return tasks.map(t => {
      const i = STANDARD_TASKS.indexOf(t.title);
      if (i < 0) return t;
      const deps = (STANDARD_DEPS[i] || []).map(idOfStd).filter(Boolean);
      return { ...t, dependsOn: deps, pos: { ...STANDARD_POS[i] } };
    });
  };

  const mkProject = (name, summary, tasks) => ({
    id: uid("p"),
    name, summary,
    tasks: linkStandardTasks(tasks),
  });

  const mkCity = (areaId, name, projects) => ({
    id: uid("c"),
    areaId,
    name,
    projects,
  });

  // ─── תחומים (top level) ─────────────────────────────────────
  // Data model: areas (תחום) → cities (מזמין עבודה) → projects → tasks.
  // Clients are still stored under the historic key "cities" so existing cloud
  // data keeps working; each one points at its area via areaId.
  // The default areas have fixed ids so every device migrates old data the same way.
  const DEFAULT_AREAS = [
    { id: "area_office", name: "משרד",           visibility: "shared", owner: null },
    { id: "area_pm",     name: "ניהול פרויקטים", visibility: "shared", owner: null },
    { id: "area_qa",     name: "הבטחת איכות",    visibility: "shared", owner: null },
  ];

  const SEED = {
    areas: DEFAULT_AREAS,
    cities: [
      mkCity("area_office", "TSK — פנימי", [
        mkProject("הגשת דוח רבעוני", "סגירת רבעון, אסיפת שותפים", [
          mkTask("איסוף נתונים פיננסיים מהנהלת חשבונות", "done",  offset(-5), "דנה לוי",   "high"),
          mkTask("בדיקת תקציב מול ביצוע",                "doing", offset(2),  "דנה לוי",   "high",
            "ממתינים לסגירת חשבוניות ספקים."),
          mkTask("הכנת מצגת לשותפים",                    "todo",  offset(7),  "אבי גרין",  "mid"),
          mkTask("העברת הדוח לרו\"ח",                    "todo",  offset(10), "דנה לוי",   "high"),
          mkTask("חידוש מנוי תוכנות",                      "todo",  offset(-6), "דנה לוי",   "mid"),
          mkTask("סידור ארכיון",                           "todo",  "",         "",          "low"),
          demoBot("אישור חשבון מספק", "michal-mail", 15, 30, "min", "high"),
          demoBot("הערת פיקוח באתר", "ron-site", 60, 120, "hour", "mid"),
          demoBot("תיאום מול ראש המטה", "shaked", 90, 120, "hour", "high"),
          demoBot("סיכום סיור", "noga-tour", 30, 45, "min", "mid"),
        ]),
        mkProject("חידוש ביטוחים", "ביטוח חבות מקצועית + מבנה", [
          mkTask("השוואת הצעות מחיר מ-3 חברות", "doing", offset(4),  "רונית שמש", "high"),
          mkTask("פגישה עם סוכן הביטוח",         "todo",  offset(9),  "רונית שמש", "mid"),
          mkTask("חתימה על הפוליסה",             "todo",  offset(14), "רונית שמש", "high"),
        ]),
        mkProject("גיוס מנהל פרויקטים נוסף", "תגבור צוות לקראת רבעון הבא", [
          mkTask("ניסוח מודעת דרושים", "done",  offset(-8), "אבי גרין", "mid"),
          mkTask("סינון קורות חיים",   "doing", offset(1),  "אבי גרין", "mid"),
          mkTask("סבב ראיונות ראשון",  "todo",  offset(8),  "אבי גרין", "high"),
        ]),
      ]),
      mkCity("area_pm", "עיריית תל אביב", [
        mkProject("תוספת רמזורים — צומת אבן גבירול", "תכנון והקמת רמזור חדש", [
          mkTask(STANDARD_TASKS[0], "done",  offset(-30), "יוסי כהן",  "high"),
          mkTask(STANDARD_TASKS[1], "done",  offset(-25), "יוסי כהן",  "high"),
          mkTask(STANDARD_TASKS[2], "done",  offset(-18), "דנה לוי",   "high"),
          mkTask(STANDARD_TASKS[3], "done",  offset(-10), "דנה לוי",   "high"),
          mkTask(STANDARD_TASKS[4], "doing", offset(4),   "אבי גרין",  "mid"),
          mkTask(STANDARD_TASKS[5], "doing", offset(8),   "אבי גרין",  "mid"),
          mkTask(STANDARD_TASKS[6], "doing", offset(11),  "רונית שמש", "high"),
          mkTask(STANDARD_TASKS[7], "todo",  offset(20),  "יוסי כהן",  "mid"),
          mkTask(STANDARD_TASKS[8], "todo",  offset(28),  "רונית שמש", "low"),
          mkTask(STANDARD_TASKS[9], "todo",  offset(35),  "דנה לוי",   "low"),
        ]),
        mkProject("שדרוג רחוב דיזנגוף", "שלב א׳ — מקטע צפוני", [
          mkTask(STANDARD_TASKS[0], "done",  offset(-14), "דנה לוי",   "high",
            "סיור ראשוני הושלם, צולמו תמונות מצב קיים."),
          mkTask(STANDARD_TASKS[1], "done",  offset(-10), "דנה לוי",   "high"),
          mkTask(STANDARD_TASKS[2], "doing", offset(3),  "יוסי כהן",  "high",
            "בקשה הוגשה, ממתינים לאישור מתכנן התנועה."),
          mkTask(STANDARD_TASKS[3], "doing", offset(7),  "יוסי כהן",  "mid"),
          mkTask(STANDARD_TASKS[4], "todo",  offset(14), "אבי גרין",  "mid"),
          mkTask(STANDARD_TASKS[5], "todo",  offset(18), "אבי גרין",  "mid"),
          mkTask(STANDARD_TASKS[6], "todo",  offset(21), "רונית שמש", "high"),
          mkTask(STANDARD_TASKS[7], "todo",  offset(28), "אבי גרין",  "low"),
          mkTask(STANDARD_TASKS[8], "todo",  offset(35), "רונית שמש", "mid"),
          mkTask(STANDARD_TASKS[9], "todo",  offset(40), "דנה לוי",   "low"),
        ]),
      ]),
      mkCity("area_qa", "חברה כלכלית אשדוד", [
        mkProject("שיפוץ כיכר המייסדים", "החלפת ריצוף ותאורה", [
          mkTask(STANDARD_TASKS[0], "doing", offset(-3), "רונית שמש", "high"),
          mkTask(STANDARD_TASKS[1], "todo",  offset(8),  "רונית שמש", "mid"),
          mkTask(STANDARD_TASKS[2], "todo",  offset(15), "דנה לוי",   "mid"),
          mkTask(STANDARD_TASKS[4], "todo",  offset(22), "אבי גרין",  "low"),
        ]),
        mkProject("שביל אופניים — שדרות הפלמ\"ח", "שלב תכנון מוקדם", [
          mkTask(STANDARD_TASKS[0], "todo", offset(5),  "יוסי כהן",  "mid"),
          mkTask(STANDARD_TASKS[1], "todo", offset(12), "יוסי כהן",  "mid"),
        ]),
      ]),
    ],
  };

  // ─── empty city / project / task factories ──────────────────
  const newArea = (name, { visibility = "shared", owner = null } = {}) =>
    ({ id: uid("a"), name, visibility, owner });
  const newCity = (name, { areaId = null, visibility = "shared", owner = null } = {}) =>
    ({ id: uid("c"), name, areaId, visibility, owner, projects: [] });

  // Old data (before areas existed) → add the default areas. Clients without an
  // area show up under "ללא תחום" until assigned in their edit dialog.
  const migrate = (data) => {
    if (!data || Array.isArray(data.areas)) return data;
    return { ...data, areas: DEFAULT_AREAS.map(a => ({ ...a })) };
  };
  const newProject = (name, summary = "", { visibility = "shared", owner = null } = {}) =>
    ({ id: uid("p"), name, summary, visibility, owner, tasks: [] });

  // Can this user see a תחום / client / project? (private items are shown only to their owner)
  const canSee = (item, email) =>
    !item.visibility || item.visibility === "shared" || !email || item.owner === email;
  const newTask = (title) => ({
    id: uid("t"),
    title,
    status: "todo",
    due: "",
    time: "",
    duration: 60,
    participants: "",
    assignee: "",
    waitingOn: "",
    priority: "mid",
    notes: "",
    createdAt: toDateInput(new Date()),
  });
  const standardTasks = () => linkStandardTasks(STANDARD_TASKS.map(t => newTask(t)));

  // ─── TODO ranking ───────────────────────────────────────────
  // Higher score = more urgent. Days overdue count 1:1; priority shifts a task
  // by a week either way; every 4 days a task has been waiting adds a day.
  const PRIO_BONUS = { high: 7, mid: 0, low: -7 };
  const todoScore = (task) => {
    const overdue = -daysUntil(task.due);
    const age = task.createdAt ? Math.max(0, -daysUntil(task.createdAt)) : 0;
    return overdue + (PRIO_BONUS[task.priority] ?? 0) + age / 4;
  };

  // daysUntil() is unchanged (always relative to the device's today).
  // This variant pins the base day so urgency helpers and tests are deterministic.
  const daysUntilFrom = (due, today) => {
    if (today == null) return daysUntil(due);
    if (!due) return null;
    const dt = new Date(due);
    if (isNaN(dt)) return null;
    const base = new Date(today);
    if (isNaN(base)) return null;
    base.setHours(0, 0, 0, 0);
    dt.setHours(0, 0, 0, 0);
    return Math.round((dt - base) / 86400000);
  };

  // Same formula as todoScore, optionally pinned to `today`. todoScore itself is unchanged.
  const todoScoreFrom = (task, today) => {
    if (!task) return 0;
    if (today == null) return todoScore(task);
    const overdue = -daysUntilFrom(task.due, today);
    const age = task.createdAt ? Math.max(0, -daysUntilFrom(task.createdAt, today)) : 0;
    return overdue + (PRIO_BONUS[task.priority] ?? 0) + age / 4;
  };

  const urgencyOf = (task, today) => {
    const days = daysUntilFrom(task && task.due, today);
    let bucket = "none";
    if (days != null) {
      if (days < 0) bucket = "overdue";
      else if (days === 0) bucket = "today";
      else if (days <= 3) bucket = "soon";
      else bucket = "later";
    }
    return { bucket, score: todoScoreFrom(task, today), daysUntil: days };
  };

  const isOpenTask = (task) => !!task && task.status !== STATUS.DONE;
  const hasDueDate = (task) => !!(task && task.due);

  // Open approved tasks that have a due date, score descending.
  // No-due and awaitingReview tasks are excluded unless opted in.
  // Confirmed: phone top-urgent shows approved tasks only.
  // Questions (kind "question") live in their own section, never in task lists.
  const isQuestion = (task) => !!(task && task.kind === "question");

  const listByUrgency = (tasks, { includeDone = false, includeAwaitingReview = false, today } = {}) =>
    (tasks || [])
      .filter((t) => !isQuestion(t))
      .filter((t) => (includeDone || isOpenTask(t)) && hasDueDate(t))
      .filter((t) => includeAwaitingReview || !t.awaitingReview)
      .slice()
      .sort((a, b) => urgencyOf(b, today).score - urgencyOf(a, today).score);

  const listTopUrgent = (tasks, { limit = 3, today } = {}) =>
    listByUrgency(tasks, { includeDone: false, includeAwaitingReview: false, today })
      .slice(0, Math.max(0, Number(limit) || 0));

  const listInbox = (tasks) =>
    (tasks || []).filter((t) => t && t.awaitingReview && isOpenTask(t) && !isWaitingLine(t));

  // ── Home page helpers (pure; all dates are the device's local calendar) ──
  const pad2 = (n) => String(n).padStart(2, "0");
  const localISO = (d) => {
    const dt = d instanceof Date ? d : new Date(d);
    return dt.getFullYear() + "-" + pad2(dt.getMonth() + 1) + "-" + pad2(dt.getDate());
  };
  const addDaysISO = (iso, n) => {
    const [y, m, d] = String(iso).split("-").map(Number);
    return localISO(new Date(y, m - 1, d + n));
  };
  // Today / tomorrow / the rest of the week (day after tomorrow up to the
  // coming Saturday; when that is closer than the day after tomorrow, the
  // Saturday after it). Overdue goes to today.
  const dayRanges = (todayIso) => {
    const [y, m, d] = String(todayIso).split("-").map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    let toSat = 6 - dow;
    if (toSat < 2) toSat += 7;
    return {
      today: todayIso,
      tomorrow: addDaysISO(todayIso, 1),
      weekFrom: addDaysISO(todayIso, 2),
      weekTo: addDaysISO(todayIso, toSat),
    };
  };
  const dayBucketOf = (due, todayIso) => {
    if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return null;
    const r = dayRanges(todayIso);
    if (due <= r.today) return "today";
    if (due === r.tomorrow) return "tomorrow";
    if (due >= r.weekFrom && due <= r.weekTo) return "week";
    return null;
  };
  // Sort inside a day column: clock time first (untimed last), then urgency.
  const byTimeThenUrgency = (todayIso) => (a, b) => {
    const ta = a.time || "99:99", tb = b.time || "99:99";
    if (a.due !== b.due && (a.due || "") && (b.due || "")) return a.due < b.due ? -1 : 1;
    if (ta !== tb) return ta < tb ? -1 : 1;
    return urgencyOf(b).score - urgencyOf(a).score;
  };
  // Tasks → { today, tomorrow, week }: open, approved, not questions.
  const dayBuckets = (tasks, todayIso) => {
    const out = { today: [], tomorrow: [], week: [] };
    for (const t of tasks || []) {
      if (!t || !isOpenTask(t) || t.awaitingReview || isQuestion(t)) continue;
      const b = dayBucketOf(t.due, todayIso);
      if (b) out[b].push(t);
    }
    const cmp = byTimeThenUrgency(todayIso);
    out.today.sort(cmp); out.tomorrow.sort(cmp); out.week.sort(cmp);
    return out;
  };

  // «המשימה הגדולה של היום»: focusDate == today wins; otherwise the most
  // urgent open approved task due today or earlier.
  const focusTaskOf = (tasks, todayIso) => {
    const open = (tasks || []).filter((t) => t && !t.awaitingReview && !isQuestion(t));
    const marked = open.find((t) => t.focusDate === todayIso);
    if (marked) return { task: marked, marked: true };
    const due = open.filter((t) => isOpenTask(t) && t.due && t.due <= todayIso)
      .sort((a, b) => urgencyOf(b).score - urgencyOf(a).score);
    return due.length ? { task: due[0], marked: false } : null;
  };
  const firstStepOf = (task) => {
    if (!task) return "";
    if (task.firstStep && String(task.firstStep).trim()) return String(task.firstStep).trim();
    return "";
  };

  // Mail links: https only. Gmail links get authuser so they open in the
  // right account. Anything else → null (shown as text, never as a link).
  const DEFAULT_MAIL_USER = "yossib@tskeng-il.co.il";
  const mailHref = (url, authuser = DEFAULT_MAIL_USER) => {
    if (typeof url !== "string") return null;
    let u;
    try { u = new URL(url.trim()); } catch (e) { return null; }
    if (u.protocol !== "https:") return null;
    if (u.hostname === "mail.google.com" && authuser && !u.searchParams.has("authuser")) {
      u.searchParams.set("authuser", authuser);
    }
    return u.toString();
  };

  // Agenda: groups of overlapping timed events (2+ items) → conflicts.
  const toMin = (hhmm) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const findConflicts = (events) => {
    const timed = (events || [])
      .filter((e) => e && !e.allDay && toMin(e.start) != null)
      .map((e) => ({ e, s: toMin(e.start), f: Math.max(toMin(e.end) ?? toMin(e.start) + 1, toMin(e.start) + 1) }))
      .sort((a, b) => a.s - b.s || a.f - b.f);
    const groups = [];
    let cur = null;
    for (const x of timed) {
      if (cur && x.s < cur.f) { cur.items.push(x.e); cur.f = Math.max(cur.f, x.f); }
      else { if (cur && cur.items.length > 1) groups.push(cur); cur = { start: x.e.start, items: [x.e], f: x.f }; }
    }
    if (cur && cur.items.length > 1) groups.push(cur);
    return groups.map((g) => ({ start: g.start, items: g.items }));
  };

  const MONEY_KINDS = [
    { key: "sign", label: "לחתימה" },
    { key: "collect", label: "לגבייה" },
    { key: "credit", label: "זיכוי" },
    { key: "other", label: "אחר" },
  ];

  // Open task with an explicit waitingOn party, or status "waiting".
  // Assignee and source do not count.
  const hasWaitingOn = (task) => {
    const w = task && task.waitingOn;
    if (w == null || w === "") return false;
    if (Array.isArray(w)) return w.some((x) => String(x || "").trim());
    if (typeof w === "object") return !!(w.name || w.person || w.party);
    return String(w).trim().length > 0;
  };
  const isWaitingOnOthers = (task) => {
    if (!task || task.status === "done") return false;
    if (task.status === "waiting") return true;
    return hasWaitingOn(task);
  };

  const pendingProposals = (task) =>
    ((task && task.proposals) || []).filter((p) => p && (!p.state || p.state === "pending"));

  // A bot task that only says «waiting on someone» is a line to read, not a
  // task to approve: it shows in «ממתין לאחרים», never in the review queue.
  const isWaitingLine = (task) => !!task && task.awaitingReview === true && isWaitingOnOthers(task);

  // Digest «waiting» line (infoItems): the date to nudge on. The bot's
  // followUp, else 5 Israeli workdays (Sun–Thu) after the line first showed.
  // Same rule as TMFeeds.followUpOf in bridge/feeds.js (which makes the task).
  const addWorkdaysISO = (iso, n) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!m) return "";
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    let left = n;
    while (left > 0) {
      d.setUTCDate(d.getUTCDate() + 1);
      const wd = d.getUTCDay();
      if (wd !== 5 && wd !== 6) left--;
    }
    return d.toISOString().slice(0, 10);
  };
  const digestFollowUp = (item) => {
    if (!item || item.section !== "waiting") return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(item.followUp || "")) return item.followUp;
    return addWorkdaysISO(item.firstSeenInDigestAt || item.digestAt, 5);
  };

  // The «ממתין לסקירה» queue: open bot tasks to approve (waiting lines aside),
  // plus any open task with a pending edit proposal.
  const isInboxTask = (task) => isOpenTask(task) &&
    ((task.awaitingReview === true && !isWaitingOnOthers(task)) || pendingProposals(task).length > 0);

  // Client-side accept/reject. Accept of kind "done" sets status done.
  // Accept of kind "edit" applies fields. Neither path is a bot write.
  const decideProposal = (task, proposalId, decision) => {
    if (!task) return { ok: false };
    const list = (task.proposals || []).map((p) => ({ ...p }));
    const proposal = list.find((p) => p.id === proposalId);
    if (!proposal || (proposal.state && proposal.state !== "pending")) return { ok: false };
    proposal.state = decision === "accept" ? "accepted" : "rejected";
    const next = { ...task, id: task.id, proposals: list };
    if (decision === "accept" && proposal.kind === "done") next.status = "done";
    else if (decision === "accept" && proposal.fields) {
      const fields = proposal.fields;
      for (const k of Object.keys(fields)) {
        if (k === "id" || k === "source" || k === "createdBy" || k === "owner" || k === "visibility") continue;
        next[k] = fields[k];
      }
    }
    return { ok: true, task: next };
  };

  const isValidDuration = (min, max) => {
    const a = typeof min === "number" ? min : Number(min);
    const b = typeof max === "number" ? max : Number(max);
    return Number.isInteger(a) && Number.isInteger(b)
      && a >= DURATION.MIN && b <= DURATION.MAX && a <= b;
  };

  const durationRangeOf = (taskOrMin, max) => {
    if (taskOrMin != null && typeof taskOrMin === "object") {
      let lo = taskOrMin.durationMin;
      let hi = taskOrMin.durationMax;
      if (lo == null && hi == null && taskOrMin.duration != null) {
        lo = hi = taskOrMin.duration;
      }
      return [lo, hi];
    }
    return [taskOrMin, max];
  };

  // A day is 8 work hours = 480 minutes [לאימות].
  const DAY_MINUTES = 480;

  const toMinutes = (value, unit) => {
    const n = typeof value === "number" ? value : Number(value);
    if (unit === "hour") return n * 60;
    if (unit === "day") return n * DAY_MINUTES;
    return n;
  };

  const formatInUnit = (mins, unit) => {
    if (unit === "min") return String(mins);
    const per = unit === "day" ? DAY_MINUTES : 60;
    const tenths = Math.round((mins / per) * 10);
    const whole = Math.trunc(tenths / 10);
    const frac = tenths % 10;
    return frac === 0 ? String(whole) : whole + "." + frac;
  };

  const autoDurationUnit = (lo, hi) => {
    if (hi < 60) return "min";
    if (hi >= DAY_MINUTES && lo % DAY_MINUTES === 0 && hi % DAY_MINUTES === 0) return "day";
    if (hi >= 60 && lo % 30 === 0 && hi % 30 === 0) return "hour";
    return "min";
  };

  const durationUnitLabel = (unit, shown, equal) => {
    if (unit === "hour") return "שע׳";
    if (unit === "day") return equal && shown === "1" ? "יום" : "ימים";
    return "דק׳";
  };

  const formatDuration = (taskOrMin, max, unit) => {
    let lo, hi, chosen;
    if (taskOrMin != null && typeof taskOrMin === "object") {
      [lo, hi] = durationRangeOf(taskOrMin);
      chosen = (typeof max === "string" ? max : null) || taskOrMin.durationUnit || null;
    } else {
      lo = taskOrMin;
      hi = max;
      chosen = unit || null;
    }
    if (!isValidDuration(lo, hi)) return "";
    const u = chosen && DURATION_UNITS.indexOf(chosen) !== -1 ? chosen : autoDurationUnit(lo, hi);
    const a = formatInUnit(lo, u);
    const b = formatInUnit(hi, u);
    const equal = lo === hi;
    const body = equal ? a : a + "–" + b;
    return body + " " + durationUnitLabel(u, a, equal);
  };

  // ─── PR1 data layer (additive) ─────────────────────────────
  // readLegacyBlob: true = read and write tasks inside the legacy
  // teams/main.state blob (rollback only). False = read teams/main/tasks
  // and write per-task docs. The app sets false in firebase-config.js.
  // The blob itself is left in Firestore.
  const YOSSI_EMAIL = "yossib@tskeng-il.co.il";
  const FLAGS = Object.assign({ readLegacyBlob: true }, window.TM_FLAGS || {});

  const isYossi = (email) => email === YOSSI_EMAIL;
  const isBotSourceKey = (source) => BOT_SOURCES.indexOf(source) !== -1;

  const allTasks = (data) => {
    const out = [];
    for (const c of (data && data.cities) || [])
      for (const p of c.projects || [])
        for (const t of p.tasks || []) out.push(t);
    return out;
  };

  const stripTasksFromTree = (data) => ({
    ...data,
    cities: ((data && data.cities) || []).map((c) => ({
      ...c,
      projects: (c.projects || []).map((p) => {
        const { tasks, ...rest } = p;
        return { ...rest, tasks: [] };
      }),
    })),
  });

  const attachTasksToTree = (data, tasks) => {
    const byProject = new Map();
    for (const t of tasks || []) {
      const key = t.projectId || "";
      if (!byProject.has(key)) byProject.set(key, []);
      byProject.get(key).push(t);
    }
    return {
      ...data,
      cities: ((data && data.cities) || []).map((c) => ({
        ...c,
        projects: (c.projects || []).map((p) => ({
          ...p,
          tasks: byProject.get(p.id) || [],
        })),
      })),
    };
  };

  const teamStateForWrite = (data) => {
    const stripped = stripTasksFromTree(data || { areas: [], cities: [] });
    return { areas: stripped.areas || [], cities: stripped.cities || [] };
  };

  const ancestorPrivacy = (data, cityId, projectId) => {
    const city = ((data && data.cities) || []).find((c) => c.id === cityId);
    const project = city && (city.projects || []).find((p) => p.id === projectId);
    const area = city && ((data && data.areas) || []).find((a) => a.id === city.areaId);
    for (const item of [project, city, area]) {
      if (item && item.visibility === "private") {
        return { visibility: "private", owner: item.owner || null, areaId: (area && area.id) || (city && city.areaId) || "" };
      }
    }
    return { visibility: "shared", owner: null, areaId: (area && area.id) || (city && city.areaId) || "" };
  };

  const canReadTask = (task, email, data) => {
    if (!task) return false;
    if (data) {
      const city = (data.cities || []).find((c) => c.id === task.cityId);
      const project = city && (city.projects || []).find((p) => p.id === task.projectId);
      const area = city && (data.areas || []).find((a) => a.id === city.areaId);
      if (area && !canSee(area, email)) return false;
      if (city && !canSee(city, email)) return false;
      if (project && !canSee(project, email)) return false;
    }
    return canSee(task, email);
  };

  // Bot-inserted tasks: only Yossi may edit or mark done in the client.
  // Joe does this through the bridge. Private items: owner only.
  const canEditTask = (task, email, data) => {
    if (!canReadTask(task, email, data)) return false;
    if (isBotSourceKey(task.source) && !isYossi(email)) return false;
    return true;
  };

  const canApproveTask = (task, email, data) =>
    canReadTask(task, email, data) && isYossi(email);

  const normalizeTask = (task, data, userEmail) => {
    if (!task) return task;
    const [rawMin, rawMax] = durationRangeOf(task);
    const lo = Number.isInteger(rawMin) ? rawMin : 60;
    const hi = Number.isInteger(rawMax) ? rawMax : lo;
    const cityId = task.cityId || "";
    const projectId = task.projectId || "";
    const priv = data
      ? ancestorPrivacy(data, cityId, projectId)
      : { visibility: task.visibility || "shared", owner: task.owner || null, areaId: task.areaId || "" };
    const durOk = isValidDuration(lo, hi);
    return {
      ...task,
      id: task.id,
      title: task.title || "",
      status: task.status || "todo",
      priority: task.priority || "mid",
      due: task.due || "",
      durationMin: durOk ? lo : 60,
      durationMax: durOk ? hi : 60,
      duration: task.duration != null ? task.duration : (durOk ? lo : 60),
      source: task.source != null ? task.source : "",
      awaitingReview: task.awaitingReview === true,
      createdBy: task.createdBy || userEmail || "",
      createdAt: task.createdAt || toDateInput(new Date()),
      projectId,
      cityId,
      areaId: task.areaId || priv.areaId || "",
      visibility: task.visibility != null ? task.visibility : priv.visibility,
      owner: task.owner !== undefined ? task.owner : priv.owner,
      version: Number.isInteger(task.version) ? task.version : 1,
    };
  };

  // Firestore rejects undefined. Drop those keys and keep null. A missing
  // owner/visibility stays missing, so rules .get() defaults do not see a change.
  const omitUndefined = (value) => {
    if (Array.isArray(value)) {
      const out = [];
      for (let i = 0; i < value.length; i++) {
        if (value[i] === undefined) continue;
        out.push(omitUndefined(value[i]));
      }
      return out;
    }
    if (!value || typeof value !== "object") return value;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value;
    const out = {};
    for (const k in value) {
      if (!Object.prototype.hasOwnProperty.call(value, k) || value[k] === undefined) continue;
      out[k] = omitUndefined(value[k]);
    }
    return out;
  };

  // Pure transaction body for a task document. existing is the current doc or null.
  // op: { type: "create"|"update"|"delete", task?, fields?, expectedVersion? }
  const applyTaskMutation = (existing, op) => {
    if (!op || !op.type) return { ok: false, error: { code: "invalid" } };
    if (op.type === "create") {
      if (existing) return { ok: false, error: { code: "conflict", message: "exists" } };
      const task = op.task || {};
      if (!task.id) return { ok: false, error: { code: "invalid" } };
      return { ok: true, doc: omitUndefined({ ...task, id: task.id, version: Number.isInteger(task.version) ? task.version : 1 }) };
    }
    if (!existing) return { ok: false, error: { code: "not_found" } };
    if (op.expectedVersion != null && existing.version !== op.expectedVersion) {
      return { ok: false, error: { code: "conflict", message: "version" } };
    }
    if (op.type === "delete") return { ok: true, doc: null, deleted: true };
    if (op.type === "update") {
      const fields = op.fields || {};
      const next = { ...existing, ...fields, id: existing.id, version: (existing.version || 1) + 1 };
      next.source = existing.source;
      next.createdBy = existing.createdBy;
      next.owner = existing.owner;
      next.visibility = existing.visibility;
      return { ok: true, doc: omitUndefined(next) };
    }
    return { ok: false, error: { code: "invalid" } };
  };

  const assembleData = ({ teamState, tasks, readLegacyBlob }) => {
    const team = migrate(teamState || { areas: [], cities: [] });
    if (readLegacyBlob) return team;
    return attachTasksToTree(stripTasksFromTree(team), tasks || []);
  };

  // Clone the team tree so blob mutations never edit the snapshot we re-read.
  const cloneTeamState = (state) => ({
    ...(state || {}),
    areas: ((state && state.areas) || []).map((a) => ({ ...a })),
    cities: ((state && state.cities) || []).map((c) => ({
      ...c,
      projects: (c.projects || []).map((p) => ({
        ...p,
        tasks: (p.tasks || []).map((task) => ({ ...task })),
      })),
    })),
  });

  const tasksByProjectId = (state) => {
    const map = new Map();
    for (const c of (state && state.cities) || []) {
      for (const p of c.projects || []) map.set(p.id, (p.tasks || []).map((task) => ({ ...task })));
    }
    return map;
  };

  // Apply area/city/project structure from `partial` but keep tasks from `current`
  // (the freshly re-read blob), so a team-doc edit cannot drop concurrent task writes.
  const mergeTeamStructurePreservingTasks = (current, partial) => {
    const base = cloneTeamState(current || { areas: [], cities: [] });
    const kept = tasksByProjectId(base);
    const areas = partial.areas ? partial.areas.map((a) => ({ ...a })) : base.areas;
    const citiesSrc = partial.cities || base.cities;
    const cities = citiesSrc.map((c) => ({
      ...c,
      projects: (c.projects || []).map((p) => {
        const { tasks, ...rest } = p;
        return { ...rest, tasks: kept.has(p.id) ? kept.get(p.id) : [] };
      }),
    }));
    return { ...base, areas, cities };
  };

  const findProjectLocation = (state, projectId) => {
    for (const c of (state && state.cities) || []) {
      for (const p of c.projects || []) {
        if (p.id === projectId) return { city: c, project: p };
      }
    }
    return null;
  };

  // Move keeps the task id and existing fields. activity records the move
  // without titles. Same project is a no-op.
  const moveTaskInState = (state, taskId, targetProjectId, now) => {
    const current = cloneTeamState(state || { areas: [], cities: [] });
    const loc = findTaskLocation(current, taskId);
    const dest = findProjectLocation(current, targetProjectId);
    if (!loc || !dest) return { ok: false, error: { code: "not_found" } };
    if (loc.project.id === dest.project.id) {
      return { ok: true, state: current, task: loc.task, fields: {}, moved: false };
    }
    const entry = {
      op: "move",
      at: now || new Date().toISOString(),
      fromProjectId: loc.project.id,
      toProjectId: dest.project.id,
      fromAreaId: loc.city.areaId || loc.task.areaId || "",
      toAreaId: dest.city.areaId || "",
    };
    const next = {
      ...loc.task,
      id: loc.task.id,
      projectId: dest.project.id,
      cityId: dest.city.id,
      areaId: dest.city.areaId || "",
      activity: [...(loc.task.activity || []), entry],
    };
    loc.project.tasks.splice(loc.index, 1);
    dest.project.tasks = dest.project.tasks || [];
    dest.project.tasks.push(next);
    return {
      ok: true,
      state: current,
      task: next,
      moved: true,
      fields: {
        projectId: next.projectId,
        cityId: next.cityId,
        areaId: next.areaId,
        activity: next.activity,
      },
    };
  };

  const findTaskLocation = (state, taskId) => {
    for (const c of (state && state.cities) || []) {
      for (const p of c.projects || []) {
        const idx = (p.tasks || []).findIndex((t) => t.id === taskId);
        if (idx !== -1) return { city: c, project: p, index: idx, task: p.tasks[idx] };
      }
    }
    return null;
  };

  // Surgical patch of the legacy state blob. op:
  //   { kind: "task", type: "create"|"update"|"delete", task?, taskId?, fields? }
  //   { kind: "team", areas?, cities? }
  const applyLegacyBlobMutation = (state, op) => {
    const current = cloneTeamState(state || { areas: [], cities: [] });
    if (!op || !op.kind) return { ok: false, error: { code: "invalid" } };
    if (op.kind === "team") {
      return { ok: true, state: mergeTeamStructurePreservingTasks(current, op) };
    }
    if (op.kind !== "task") return { ok: false, error: { code: "invalid" } };
    if (op.type === "create") {
      const task = op.task;
      if (!task || !task.id) return { ok: false, error: { code: "invalid" } };
      if (findTaskLocation(current, task.id)) {
        return { ok: false, error: { code: "conflict", message: "exists" } };
      }
      for (const c of current.cities) {
        if (task.cityId && c.id !== task.cityId) continue;
        for (const p of c.projects || []) {
          if (task.projectId && p.id !== task.projectId) continue;
          p.tasks = p.tasks || [];
          p.tasks.push({ ...task });
          return { ok: true, state: current };
        }
      }
      return { ok: false, error: { code: "not_found" } };
    }
    const taskId = op.taskId || (op.task && op.task.id);
    const loc = findTaskLocation(current, taskId);
    if (!loc) return { ok: false, error: { code: "not_found" } };
    if (op.type === "move") {
      return moveTaskInState(state, taskId, op.targetProjectId, op.at);
    }
    if (op.type === "update") {
      loc.project.tasks[loc.index] = { ...loc.task, ...(op.fields || {}), id: loc.task.id };
      return { ok: true, state: current };
    }
    if (op.type === "delete") {
      loc.project.tasks = loc.project.tasks.filter((t) => t.id !== taskId);
      for (const c of current.cities) {
        for (const p of c.projects || []) {
          p.tasks = (p.tasks || []).map((t) =>
            (t.dependsOn || []).includes(taskId)
              ? { ...t, dependsOn: t.dependsOn.filter((id) => id !== taskId) }
              : t
          );
        }
      }
      return { ok: true, state: current, deleted: true };
    }
    return { ok: false, error: { code: "invalid" } };
  };

  // replaceAll / resetSeed are local/demo only — never in signed-in cloud mode.
  const canBulkReplaceData = (isCloud) => !isCloud;

  // ─── per-area color palette (stable, hash-based) ────────────
  const AREA_COLORS = [
    { key: "indigo", bar: "#6366f1", soft: "#eef2ff", ink: "#3730a3" },
    { key: "teal",   bar: "#14b8a6", soft: "#ccfbf1", ink: "#115e59" },
    { key: "ochre",  bar: "#d97706", soft: "#fef3c7", ink: "#92400e" },
    { key: "plum",   bar: "#a855f7", soft: "#f5f3ff", ink: "#6b21a8" },
    { key: "sage",   bar: "#65a30d", soft: "#ecfccb", ink: "#3f6212" },
    { key: "coral",  bar: "#e11d48", soft: "#ffe4e6", ink: "#9f1239" },
    { key: "slate",  bar: "#64748b", soft: "#f1f5f9", ink: "#334155" },
  ];
  const areaColorFor = (id) => {
    const s = String(id || "");
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return AREA_COLORS[Math.abs(h) % AREA_COLORS.length];
  };

  window.TM = {
    STANDARD_TASKS,
    STATUSES, STATUS_BY_KEY,
    PRIORITIES, PRIORITY_BY_KEY,
    APP_NAME, STATUS, PRIORITY, DURATION, DURATION_UNITS, SOURCES, SOURCE_BY_KEY, BOT_SOURCES,
    AREA_COLORS, areaColorFor,
    SEED,
    uid,
    toDateInput, formatHeDate, daysUntil,
    taskProgress, tasksProgress,
    calendarUrl,
    blockersOf, taskState, wouldCycle, dependencyLayout, linkStandardTasks,
    WEEKDAYS, MONTHS, firstRecurDue, nextRecurDue, recurFromDue, recurLabel,
    rollTask, rollAllRecurring, quickDoneStatus,
    DEFAULT_AREAS, migrate,
    newArea, newCity, newProject, newTask, standardTasks,
    canSee, todoScore,
    urgencyOf, listByUrgency, listTopUrgent, listInbox, isWaitingOnOthers,
    isQuestion, localISO, addDaysISO, dayRanges, dayBucketOf, dayBuckets,
    focusTaskOf, firstStepOf, mailHref, findConflicts, MONEY_KINDS,
    pendingProposals, decideProposal, isWaitingLine, isInboxTask, addWorkdaysISO, digestFollowUp,
    isValidDuration, formatDuration, toMinutes,
    FLAGS, YOSSI_EMAIL, isYossi, isBotSourceKey,
    allTasks, stripTasksFromTree, attachTasksToTree, teamStateForWrite,
    ancestorPrivacy, canReadTask, canEditTask, canApproveTask,
    normalizeTask, applyTaskMutation, omitUndefined, assembleData,
    cloneTeamState, mergeTeamStructurePreservingTasks, findTaskLocation,
    findProjectLocation, moveTaskInState, applyLegacyBlobMutation, canBulkReplaceData,
  };
})();
