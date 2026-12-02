// home.jsx — home page («היום») and the bottom-bar pages: money, waiting,
// info, tenders, questions, dates, review. One responsive component per
// page (desktop and phone share it; CSS does the layout).
// Reads tasks through the store and the feeds (digest / agenda / info items)
// through useFeeds. Nothing here deletes anything.

const { useState: hUseState, useMemo: hUseMemo, useEffect: hUseEffect, useRef: hUseRef } = React;

// ───────────────────────────────────────────────────────────
// Navigation
// ───────────────────────────────────────────────────────────
const NAV_SVG = {
  home: <path d="M4 11l8-7 8 7v8a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z" />,
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  money: <><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6.5 12h.01M17.5 12h.01" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  mail: <><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="M3.5 7l8.5 6 8.5-6" /></>,
  doc: <><path d="M7 3h7l5 5v12a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  help: <><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.5a2.5 2.5 0 014.8 1c0 1.7-2.4 2-2.4 3.5M12 17h.01" /></>,
  cal: <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /></>,
  sun: <><circle cx="12" cy="12" r="3.5" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></>,
  warn: <><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17h.01" /></>,
  cake: <><path d="M4 20h16v-7a2 2 0 00-2-2H6a2 2 0 00-2 2zM4 15c2 1.5 4 1.5 5.3 0 1.4 1.5 4 1.5 5.4 0 1.3 1.5 3.3 1.5 5.3 0M12 11V8" /><path d="M12 4.5l.01.01" /></>,
  chevron: <path d="M15 6l-6 6 6 6" />,
};
const NavIcon = ({ name }) => <svg className="ico hm-ico" viewBox="0 0 24 24" aria-hidden="true">{NAV_SVG[name]}</svg>;

const HOME_NAV = [
  { key: "home", label: "בית", icon: "home", href: "/" },
  { key: "board", label: "משימות", icon: "list", href: "/board" },
  { key: "money", label: "כסף", icon: "money", href: "/money" },
  { key: "waiting", label: "ממתינים", icon: "clock", href: "/waiting" },
  { key: "info", label: "לידיעה", icon: "mail", href: "/info", feed: "info" },
  { key: "tenders", label: "מכרזים", icon: "doc", href: "/tenders", feed: "info" },
  { key: "questions", label: "שאלות", icon: "help", href: "/questions" },
  { key: "dates", label: "תאריכים", icon: "cal", href: "/dates", feed: "dates" },
  { key: "review", label: "סקירה", icon: "sun", href: "/review" },
];

const PAGE_META = {
  home: { title: "היום", sub: "מיקוד הבוקר · דף הבית" },
  money: { title: "כסף ואישורים", sub: "לחתימה, למעקב, ובקשות פתוחות" },
  waiting: { title: "מחכים לאחרים", sub: "מה תלוי במישהו אחר" },
  info: { title: "לידיעה", sub: "מיילים גלויים עד שמסמנים «ראיתי»" },
  tenders: { title: "מכרזים", sub: "מה על השולחן ומה מחכה להחלטה" },
  questions: { title: "שאלות פתוחות", sub: "עם המלצה, לפני החלטה" },
  dates: { title: "תאריכים אישיים", sub: "ימי הולדת ואירועים אישיים" },
  review: { title: "ממתין לסקירה", sub: "חדש מהבוטים, לפני הקליטה ללוח" },
};

// A page with a feed shows only once that feed exists (phase 3/4 data).
function navItems(feeds) {
  return HOME_NAV.filter(n => !n.feed || (feeds && feeds[n.feed]));
}

function BottomNav({ active, counts, feeds }) {
  return (
    <nav className="hm-nav" aria-label="ניווט ראשי">
      <div className="hm-nav-in" role="tablist">
        {navItems(feeds).map(n => {
          const on = n.key === active;
          const c = counts && counts[n.key];
          return (
            <a key={n.key} href={"#" + n.href} role="tab" aria-selected={on}
              className={"hm-nav-item" + (on ? " is-on" : "")}
              onClick={(e) => { e.preventDefault(); window.go(n.href); window.scrollTo(0, 0); }}>
              <span className="hm-nav-ico"><NavIcon name={n.icon} />{c > 0 && <span className="hm-nav-badge">{c > 99 ? "99+" : c}</span>}</span>
              <span className="hm-nav-label">{n.label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}

// ───────────────────────────────────────────────────────────
// Feeds: digests, agenda, info items, personal dates.
// Phase 3/4 wires these to Firestore snapshots written by Apps Script.
// Until then production has none (their pages stay hidden); the local
// preview uses invented demo data only.
// ───────────────────────────────────────────────────────────
function demoFeeds() {
  const today = window.TM.localISO(new Date());
  const day = (n) => window.TM.addDaysISO(today, n);
  const now = new Date();
  const at = (h, m) => { const d = new Date(now); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const mail = (id) => "https://mail.google.com/mail/u/0/#inbox/demo" + id;
  const info = [
    { id: "i1", section: "info", project: "פרויקט אלון", title: "המתכנן שלח גרסה מעודכנת של תוכנית ההסדרים.", link: mail(1), source: "michal-mail" },
    { id: "i2", section: "info", project: "גשר הנחל", title: "סיכום ישיבת תיאום מהשבוע שעבר.", link: mail(2), source: "michal-mail" },
    { id: "i3", section: "info", project: "מבנה ציבור צפון", title: "RFI 07 מהיועץ. לידיעה בלבד.", link: mail(3), source: "michal-mail" },
    { id: "i4", section: "info", project: "פרויקט אלון", title: "הפגישה עם המפקח בוטלה.", link: mail(4), source: "michal-mail" },
    { id: "i5", section: "info", project: "חניון מרכזי", title: "הקבלן אישר את לוח הזמנים המעודכן.", link: mail(5), source: "michal-mail" },
    { id: "i6", section: "info", project: "גשר הנחל", title: "תעודת בדיקה למעקות התקבלה.", link: mail(6), source: "michal-mail" },
    { id: "i7", section: "info", project: "מבנה ציבור צפון", title: "עדכון חשבון ביניים נשלח למזמין.", link: mail(7), source: "michal-mail" },
    { id: "t1", section: "tenders", project: "רשות לדוגמה", title: "מכרז פיקוח לשיקום כבישים", note: "פיקוח וניהול. המלצה: לא לגשת (תנאי סף).", deadline: day(20), status: "לא לגשת", link: mail(8), source: "michal-mail" },
    { id: "t2", section: "tenders", project: "מועצה לדוגמה", title: "שיפוץ מבני ציבור", note: "ניהול ופיקוח. רלוונטיות נמוכה.", deadline: day(7), status: "רלוונטיות נמוכה", link: mail(9), source: "michal-mail" },
    { id: "t3", section: "tenders", project: "עירייה לדוגמה", title: "ניהול תכנון ותיאום", note: "לאימות באתר המקור.", deadline: day(9), status: "לאימות", link: mail(10), source: "michal-mail" },
    { id: "w1", section: "waiting", project: "חניון מרכזי", title: "מחכים לאישור הקונסטרוקטור לפרט הרמפה.", link: mail(11), source: "michal-mail", waitingOn: "הקונסטרוקטור", followUp: day(-1), nudgedAt: today },
    { id: "w2", section: "waiting", project: "גשר הנחל", title: "ממתינים לתעודות בדיקה מהמעבדה.", link: mail(12), source: "joe", waitingOn: "המעבדה", firstSeenInDigestAt: day(-2) + "T06:00" },
  ];
  return {
    demo: true,
    lastUpdated: { at: at(6, 20), by: "ג'ו" },
    digests: [
      { bot: "michal-mail", updatedAt: at(5, 45), summary: "3 משימות חדשות, 1 מחכה לאחרים, 7 לידיעה, 3 מכרזים. לא נשלח ולא נמחק דבר.", counts: { info: 7, tenders: 3, waiting: 1 } },
      { bot: "ron-site", updatedAt: null }, { bot: "noga-tour", updatedAt: null }, { bot: "ido", updatedAt: null },
    ],
    agenda: {
      syncedAt: at(6, 15),
      days: {
        [today]: [
          { id: "e1", start: "07:45", end: "08:30", title: "אימון בוקר", label: "אישי", calendarKey: "tsk" },
          { id: "e2", start: "09:00", end: "10:30", title: "ישיבת תיאום שבועית", label: "אתר", calendarKey: "tsk", htmlLink: "https://calendar.google.com/" },
          { id: "e3", start: "12:00", end: "13:00", title: "שיחה עם המתכנן", calendarKey: "tsk" },
          { id: "e4", start: "12:00", end: "12:30", title: "סגירת חשבון מול הקבלן", calendarKey: "tasks" },
          { id: "e5", start: "12:30", end: "14:00", title: "עבודה משרדית", calendarKey: "tasks" },
          { id: "e6", start: "16:45", end: "17:30", title: "איסוף מהגן", label: "אישי", calendarKey: "tsk" },
        ],
        [day(1)]: [{ id: "e7", start: "09:30", end: "11:00", title: "סיור באתר", calendarKey: "tsk" }, { id: "e8", start: "18:00", end: "19:00", title: "אימון", calendarKey: "tsk" }],
        [day(2)]: [{ id: "e9", start: "10:30", end: "15:00", title: "משרד + סיור", calendarKey: "tsk" }],
      },
    },
    info,
    dates: [
      { id: "d1", date: today, name: "דנה", note: "יום הולדת היום." },
      { id: "d2", date: day(12), name: "נועם", note: "יום הולדת. תזכורת שבוע לפני." },
    ],
  };
}

// Calendar snapshot docs (agenda/{YYYY-MM-DD} and agenda/_dates) → the
// shape the agenda, week and dates views use. No docs → null (hidden).
function agendaFromDocs(docs) {
  if (!docs || !docs.length) return { agenda: null, dates: null };
  const days = {};
  let syncedAt = null, dates = null;
  for (const d of docs) {
    if (d.id === "_dates") { dates = Array.isArray(d.items) ? d.items : []; continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.id)) continue;
    days[d.id] = Array.isArray(d.events) ? d.events : [];
    if (d.syncedAt && (!syncedAt || d.syncedAt > syncedAt)) syncedAt = d.syncedAt;
  }
  return { agenda: Object.keys(days).length ? { syncedAt, days } : null, dates };
}

// Live feeds from the cloud snapshots (infoItems, digests, agenda). A digest
// older than 20 hours counts as «אין עדכון חדש».
function liveFeeds(cloudFeeds) {
  const info = cloudFeeds && cloudFeeds.info;
  const raw = (cloudFeeds && cloudFeeds.digests) || [];
  const fresh = (d) => d.updatedAt && Date.now() - new Date(d.updatedAt).getTime() < 20 * 3600 * 1000;
  const digests = raw.map(d => ({ bot: d.source || d.bot, updatedAt: fresh(d) ? d.updatedAt : null, summary: d.summary || "", counts: d.counts || {} }));
  const { agenda, dates } = agendaFromDocs(cloudFeeds && cloudFeeds.agenda);
  const newest = raw.filter(d => d.updatedAt).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
  return {
    digests, info: info || null, agenda, dates,
    lastUpdated: newest ? { at: newest.updatedAt, by: sourceShort(newest.source || newest.bot) } : null,
  };
}

function useFeeds(cloud) {
  const demo = hUseMemo(() => (window.IS_DEV ? demoFeeds() : null), []);
  const base = demo || liveFeeds(cloud && cloud.feeds);
  // Optimistic seen / decision marks on top of the snapshot. Live writes go
  // to infoItems (rules allow only seenAt, seenBy, decision); a failed write
  // drops the mark again and says so. The preview keeps marks in memory.
  const [marks, setMarks] = hUseState({});
  const write = (id, decision, seen) => {
    setMarks(m => ({ ...m, [id]: seen ? { seenAt: new Date().toISOString(), decision: decision || "" } : { seenAt: null, decision: "" } }));
    if (demo || !cloud || !cloud.markInfoItem) return;
    cloud.markInfoItem(id, decision, seen).then((res) => {
      if (res && res.ok) return;
      setMarks(m => { const n = { ...m }; delete n[id]; return n; });
      window.toastInfo && window.toastInfo("לא נשמר. נסה שוב.", "");
    });
  };
  const mark = (id, decision) => write(id, decision, true);
  const unmark = (id) => write(id, "", false);
  const info = base.info && base.info.map(it => marks[it.id] ? { ...it, ...marks[it.id] } : it);
  return { ...base, info, mark, unmark };
}

// ───────────────────────────────────────────────────────────
// Shared bits
// ───────────────────────────────────────────────────────────
// Area color (same tones as the board): "tone-<x>" class for a row.
const toneOf = (r) => (r && r.area ? "tone-" + window.areaTone(r.area.id) : "");
// Calendar events: the linked task's area, else the calendar's own color.
const evToneOf = (ev, rowOf) => {
  const r = ev && ev.taskId && rowOf ? rowOf(ev.taskId) : null;
  return r ? toneOf(r) : "cal-" + String((ev && ev.calendarKey) || "other").replace(/[^a-z0-9-]/g, "");
};

const fmtDayMonth = (iso) => { const [, m, d] = String(iso).split("-"); return d + "/" + m; };
const fmtStamp = (ts) => {
  if (!ts) return "";
  const d = new Date(ts);
  if (isNaN(d)) return "";
  const p = (n) => String(n).padStart(2, "0");
  return p(d.getDate()) + "/" + p(d.getMonth() + 1) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
};
const sourceShort = (key) => {
  const s = window.TM.SOURCE_BY_KEY[key];
  return s ? s.label.split(" · ")[0] : "";
};
const rowTitle = (r) => [r.project && r.project.name, r.task.title].filter(Boolean).join(" · ");
const firstLine = (s) => String(s || "").split("\n").map(x => x.trim()).find(Boolean) || "";

function Section({ title, sub, count, actions, children, className = "", id }) {
  return (
    <section className={"panel hm-sec " + className} id={id}>
      <div className="hm-sec-head">
        <h2>{title}</h2>
        {sub && <span className="hm-sec-sub">{sub}</span>}
        <span className="hm-sec-spacer" />
        {actions}
        {count != null && <span className="count">{count}</span>}
      </div>
      {children}
    </section>
  );
}

// Show `limit` items, then «הצג הכל (N)» in place. Remembered per session.
function useExpand(key) {
  const k = "tm_expand_" + key;
  const [open, setOpen] = hUseState(() => { try { return sessionStorage.getItem(k) === "1"; } catch (e) { return false; } });
  const toggle = () => setOpen(o => { try { sessionStorage.setItem(k, o ? "" : "1"); } catch (e) {} return !o; });
  return [open, toggle];
}

// Horizontal strip with a scroll arrow (desktop); a plain list on phones.
function Carousel({ children }) {
  const ref = hUseRef(null);
  const [more, setMore] = hUseState(false);
  hUseEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setMore(Math.abs(el.scrollLeft) + el.clientWidth < el.scrollWidth - 4);
    check();
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => { el.removeEventListener("scroll", check); window.removeEventListener("resize", check); };
  }, [children]);
  return (
    <div className="hm-car">
      <div className="hm-car-track" ref={ref}>{children}</div>
      {more && (
        <button type="button" className="hm-car-next" aria-label="עוד"
          onClick={() => ref.current && ref.current.scrollBy({ left: -ref.current.clientWidth * 0.8, behavior: "smooth" })}>
          <NavIcon name="chevron" />
        </button>
      )}
    </div>
  );
}

function PageHead({ page, feeds }) {
  const meta = PAGE_META[page] || PAGE_META.home;
  const lu = feeds && feeds.lastUpdated;
  return (
    <div className="hm-head">
      <div className="hm-head-main">
        <div className="hm-date">{new Date().toLocaleDateString("he-IL", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
        <h1 className="hm-title">{meta.title}</h1>
        <div className="hm-sub">{meta.sub}</div>
      </div>
      {lu && lu.at && (
        <div className="hm-stamp">
          <div>עדכון אחרון {fmtStamp(lu.at)}</div>
          <div>שעון ישראל{lu.by ? " · עודכן ע״י " + lu.by : ""}</div>
        </div>
      )}
    </div>
  );
}

// ── Digest strip (all pages) ──
function DigestStrip({ feeds }) {
  const [open, setOpen] = hUseState(null);
  const list = (feeds && feeds.digests) || [];
  if (!list.length) return null;
  const fresh = list.filter(d => d.updatedAt);
  const quiet = list.filter(d => !d.updatedAt).map(d => sourceShort(d.bot)).filter(Boolean);
  const newest = fresh.reduce((m, d) => Math.max(m, new Date(d.updatedAt).getTime() || 0), 0);
  const stale = !fresh.length || Date.now() - newest > 24 * 3600 * 1000;
  const go = (page) => { setOpen(null); window.go("/" + page); window.scrollTo(0, 0); };
  const COUNT_LABEL = { info: "לידיעה", tenders: "מכרזים", waiting: "ממתינים" };
  return (
    <>
      <div className={"hm-digest" + (stale ? " is-stale" : "")}>
        <span className="hm-digest-ico"><NavIcon name="sun" /></span>
        <div className="hm-digest-text">
          {!fresh.length && <span>אין דיווח מהבוטים מאז אתמול.</span>}
          {fresh.map(d => (
            <button key={d.bot} type="button" className="hm-digest-item" onClick={() => setOpen(d)}>
              <strong>{sourceShort(d.bot)} · {fmtStamp(d.updatedAt)}:</strong> {d.summary}
            </button>
          ))}
          {quiet.length > 0 && <span className="hm-digest-quiet"> · <strong>{quiet.join(", ").replace(/, ([^,]*)$/, " ו$1")}:</strong> אין עדכון חדש.</span>}
          {stale && fresh.length > 0 && <span className="hm-digest-warn"> הדיגסט לא התעדכן מאז {fmtStamp(newest)}.</span>}
        </div>
      </div>
      {open && (
        <window.Modal title={"דיגסט " + sourceShort(open.bot) + " · " + fmtStamp(open.updatedAt)} onClose={() => setOpen(null)}
          footer={<button className="btn" onClick={() => setOpen(null)}>סגירה</button>}>
          <p className="hm-digest-full">{open.summary}</p>
          <div className="hm-chips">
            {Object.entries(open.counts || {}).filter(([k, n]) => n > 0 && COUNT_LABEL[k]).map(([k, n]) => (
              <button key={k} type="button" className="chip chip-btn" onClick={() => go(k)}>{n} {COUNT_LABEL[k]}</button>
            ))}
          </div>
        </window.Modal>
      )}
    </>
  );
}

// ───────────────────────────────────────────────────────────
// HOME
// ───────────────────────────────────────────────────────────
function FocusCard({ focusRow, marked, candidates, actions, onOpen, userEmail }) {
  const [picking, setPicking] = hUseState(false);
  const todayIso = window.TM.localISO(new Date());
  if (!focusRow) {
    return (
      <section className="panel hm-focus is-empty">
        <div className="hm-focus-label">המשימה הגדולה של היום</div>
        <p className="hm-empty-line">לא נבחרה משימה גדולה להיום.</p>
        {candidates.length > 0 && <button className="btn btn-sm" onClick={() => setPicking(true)}>בחר משימה</button>}
        {picking && (
          <window.Modal title="בחירת המשימה הגדולה" onClose={() => setPicking(false)}
            footer={<button className="btn" onClick={() => setPicking(false)}>ביטול</button>}>
            <ul className="hm-pick">
              {candidates.map(r => (
                <li key={r.task.id}>
                  <button type="button" onClick={() => {
                    actions.updateTask(r.city.id, r.project.id, r.task.id, { focusDate: todayIso });
                    setPicking(false);
                  }}>
                    <span>{rowTitle(r)}</span>
                    <window.DueText task={r.task} urg={r.urg} />
                  </button>
                </li>
              ))}
            </ul>
          </window.Modal>
        )}
      </section>
    );
  }
  const { task, urg } = focusRow;
  const done = task.status === "done";
  const step = window.TM.firstStepOf(task);
  const canDone = window.mayQuickDone(task, userEmail);
  const overdue = urg.bucket === "overdue";
  return (
    <section className={"panel hm-focus hm-tone " + toneOf(focusRow) + (overdue && !done ? " is-overdue" : "") + (done ? " is-done" : "")}
      role="button" tabIndex={0} onClick={() => onOpen(focusRow)}
      onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOpen(focusRow); }}>
      <div className="hm-focus-top">
        <span className="hm-focus-label">המשימה הגדולה של היום</span>
        {task.money && <span className="chip chip-money">כסף</span>}
        {!done && overdue && <span className="chip chip-late">{window.TM.daysUntil(task.due) === -1 ? "באיחור יום" : "באיחור " + -window.TM.daysUntil(task.due) + " ימים"}</span>}
        {!done && urg.bucket === "today" && <span className="chip chip-soon">היום</span>}
        <window.SourceChip source={task.source} />
        <window.MailChip emails={task.emails} />
      </div>
      <div className="hm-focus-main">
        {canDone && (
          <button type="button" className={"hm-focus-check" + (done ? " is-done" : "")} aria-label={done ? "החזר לפתוח" : "בוצע"}
            onClick={(e) => { e.stopPropagation(); window.quickDone(focusRow, e.currentTarget, actions); }}>
            {done && window.Icon.check}
          </button>
        )}
        <div>
          <h2 className="hm-focus-title">{rowTitle(focusRow)}</h2>
          {done ? (
            <p className="hm-focus-note">סגרת את המשימה הגדולה. <button type="button" className="linkish"
              onClick={(e) => { e.stopPropagation(); window.quickDone(focusRow, e.currentTarget, actions); }}>החזר לפתוח</button></p>
          ) : task.notes ? <p className="hm-focus-note">{task.notes}</p> : null}
        </div>
      </div>
      {step && !done && (
        <div className="hm-step">
          <span className="hm-step-n">1</span>
          <div><div className="hm-step-label">צעד ראשון</div><div>{step}</div></div>
        </div>
      )}
      {!marked && !done && <div className="hm-focus-hint">נבחרה אוטומטית: הדחופה ביותר עד היום</div>}
    </section>
  );
}

function AgendaEvent({ ev, onOpenTask, rowOf }) {
  const open = () => {
    if (ev.taskId && onOpenTask(ev.taskId)) return;
    if (ev.htmlLink) window.open(ev.htmlLink, "_blank", "noopener,noreferrer");
  };
  return (
    <button type="button" className={"hm-ev hm-dot " + evToneOf(ev, rowOf)} onClick={open} disabled={!ev.taskId && !ev.htmlLink}>
      <span className="hm-ev-title">{ev.title}</span>
      {(ev.label || ev.location) && <span className="hm-ev-sub">{ev.label || ev.location}</span>}
      {ev.taskId && ev.htmlLink && (
        <a className="hm-ev-cal" href={ev.htmlLink} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>ביומן</a>
      )}
    </button>
  );
}

function AgendaCard({ feeds, onOpenTask, rowOf }) {
  const todayIso = window.TM.localISO(new Date());
  const ag = feeds.agenda;
  const events = ((ag.days || {})[todayIso] || []).slice().sort((a, b) => (a.allDay ? -1 : 0) || String(a.start).localeCompare(String(b.start)));
  const groups = window.TM.findConflicts(events);
  const inGroup = new Map();
  groups.forEach(g => g.items.forEach(e => inGroup.set(e, g)));
  const rows = [];
  const placed = new Set();
  for (const ev of events) {
    const g = inGroup.get(ev);
    if (g) { if (!placed.has(g)) { placed.add(g); rows.push({ g, start: g.start }); } }
    else rows.push({ ev, start: ev.allDay ? "כל היום" : ev.start });
  }
  const synced = ag.syncedAt && window.TM.localISO(new Date(ag.syncedAt)) === todayIso;
  const bdays = (feeds.dates || []).filter(d => d.date === todayIso);
  const he = new Date().toLocaleDateString("he-IL", { weekday: "short" });
  return (
    <section className="panel hm-agenda">
      <div className="hm-sec-head">
        <h2>היום וקדימה</h2>
        <span className="hm-sec-sub">{he} {fmtDayMonth(todayIso)} · מהיומן</span>
        <span className="hm-sec-spacer" />
        <span className="count">{events.length}</span>
      </div>
      {!synced && <div className="hm-warn-line">היומן לא סונכרן היום (עודכן לאחרונה {fmtStamp(ag.syncedAt) || "—"}).</div>}
      {!events.length ? <div className="panel-empty">אין אירועים ביומן היום.</div> : (
        <ol className="hm-timeline">
          {rows.map((r, i) => (
            <li key={i} className="hm-tl-row">
              <span className="hm-tl-time">{r.start}</span>
              <span className="hm-tl-dot" />
              {r.g ? (
                <div className="hm-conflict" role="group" aria-label="התנגשות">
                  <div className="hm-conflict-head"><NavIcon name="warn" /> התנגשות בשעה {r.g.start} · {r.g.items.length === 2 ? "שני" : r.g.items.length === 3 ? "שלושה" : r.g.items.length} פריטים</div>
                  <ul>{r.g.items.map(ev => <li key={ev.id}><AgendaEvent ev={ev} onOpenTask={onOpenTask} rowOf={rowOf} /> <span className="hm-ev-time">{ev.start}–{ev.end}</span></li>)}</ul>
                </div>
              ) : <AgendaEvent ev={r.ev} onOpenTask={onOpenTask} rowOf={rowOf} />}
            </li>
          ))}
        </ol>
      )}
      {bdays.length > 0 && (
        <button type="button" className="hm-bday" onClick={() => window.go("/dates")}>
          <NavIcon name="cake" /> {bdays.map(b => b.name).join(", ")} · {bdays[0].note || "יום הולדת היום"}
        </button>
      )}
    </section>
  );
}

const DOW = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
const dowOf = (iso) => { const [y, m, d] = iso.split("-").map(Number); return DOW[new Date(y, m - 1, d).getDay()]; };

function WeekCard({ board, feeds, hours, onOpen, rowOf }) {
  const todayIso = window.TM.localISO(new Date());
  const R = window.TM.dayRanges(todayIso);
  const days = [{ from: R.tomorrow, to: R.tomorrow, tag: "מחר", target: "col-tomorrow" }];
  if (R.weekFrom <= R.weekTo) {
    days.push({ from: R.weekFrom, to: R.weekFrom, target: "col-week" });
    if (window.TM.addDaysISO(R.weekFrom, 1) <= R.weekTo) days.push({ from: window.TM.addDaysISO(R.weekFrom, 1), to: R.weekTo, target: "col-week" });
  }
  const agDays = (feeds.agenda && feeds.agenda.days) || {};
  const cap = (hours || 8) * 60;
  return (
    <section className="panel hm-week">
      <div className="hm-sec-head"><h2>מחר והשבוע</h2></div>
      {days.map(d => {
        const tasks = board.filter(r => window.TM.isQuestion(r.task) === false && r.task.status !== "done" && r.task.due >= d.from && r.task.due <= d.to)
          .sort((a, b) => (a.task.due + (a.task.time || "99")).localeCompare(b.task.due + (b.task.time || "99")));
        const evs = [];
        for (let x = d.from; x <= d.to; x = window.TM.addDaysISO(x, 1)) (agDays[x] || []).forEach(e => evs.push(e));
        const nDays = Math.round((new Date(d.to) - new Date(d.from)) / 86400000) + 1;
        const mins = tasks.reduce((s, r) => s + (r.task.durationMin || 0), 0)
          + evs.reduce((s, e) => { const a = /^(\d+):(\d+)/.exec(e.start || ""), b = /^(\d+):(\d+)/.exec(e.end || ""); return s + (a && b ? Math.max(0, (b[1] * 60 + +b[2]) - (a[1] * 60 + +a[2])) : 0); }, 0);
        const busy = mins > cap * nDays;
        const head = d.from === d.to
          ? `${dowOf(d.from)} · ${fmtDayMonth(d.from)}${d.tag ? " · " + d.tag : ""}`
          : `${dowOf(d.from)}–${dowOf(d.to)} · ${fmtDayMonth(d.from)}–${fmtDayMonth(d.to)}`;
        return (
          <div key={d.from} className="hm-day">
            <div className="hm-day-head">
              <button type="button" className="linkish hm-day-title" onClick={() => {
                const el = document.getElementById(d.target); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
              }}>{head}</button>
              {busy && <span className="chip chip-busy">עמוס</span>}
            </div>
            {evs.length > 0 && (
              <div className="hm-day-evs">
                {evs.map((e, i) => (
                  <span key={e.id || i}>{i > 0 && " · "}<span className={"hm-dot " + evToneOf(e, rowOf)} />
                    {e.htmlLink ? <a href={e.htmlLink} target="_blank" rel="noopener noreferrer">{e.start} {e.title}</a> : <>{e.start} {e.title}</>}
                  </span>
                ))}
              </div>
            )}
            {tasks.length > 0 && (
              <div className="hm-chips">
                {tasks.map(r => (
                  <button key={r.task.id} type="button" className={"chip chip-btn hm-task-chip hm-dot " + toneOf(r)} onClick={() => onOpen(r)}>
                    {r.task.time ? r.task.time + " " : ""}{r.task.title}
                  </button>
                ))}
              </div>
            )}
            {!evs.length && !tasks.length && <div className="hm-day-empty">אין אירועים או משימות.</div>}
          </div>
        );
      })}
    </section>
  );
}

function TaskColumn({ id, title, rows, limit, empty, onOpen, onToggleDone, userEmail, footer }) {
  const [all, toggle] = useExpand(id);
  const shown = all ? rows : rows.slice(0, limit);
  return (
    <section className="panel hm-col" id={id}>
      <div className="hm-sec-head"><h2>{title}</h2><span className="hm-sec-spacer" /><span className="count">{rows.length}</span></div>
      {!rows.length ? <div className="panel-empty">{empty}</div> : (
        <div className="hm-col-list">
          {shown.map(r => (
            <window.TaskCard key={r.task.id} row={r} onOpen={onOpen} compact onToggleDone={onToggleDone} userEmail={userEmail} />
          ))}
        </div>
      )}
      {rows.length > limit && (
        <button type="button" className="hm-more" onClick={toggle}>{all ? "הצג פחות" : `הצג הכל (${rows.length})`}</button>
      )}
      {footer}
    </section>
  );
}

function HomePage({ board, feeds, actions, onOpen, userEmail, tree, allRows }) {
  const narrow = window.useNarrow();
  const [hours] = window.useWorkHours();
  const todayIso = window.TM.localISO(new Date());
  const tasks = board.map(r => r.task);
  const byId = hUseMemo(() => new Map(board.map(r => [r.task.id, r])), [board]);
  const focus = window.TM.focusTaskOf(tasks, todayIso);
  const focusRow = focus && byId.get(focus.task.id);
  const buckets = window.TM.dayBuckets(tasks, todayIso);
  const toRows = (list) => list.map(t => byId.get(t.id)).filter(Boolean);
  const cols = { today: toRows(buckets.today), tomorrow: toRows(buckets.tomorrow), week: toRows(buckets.week) };
  const candidates = [...cols.today, ...cols.tomorrow];
  const top3 = toRows(window.TM.listTopUrgent(tasks, { limit: 3 }));
  const undated = board.filter(r => r.task.status !== "done" && !r.task.due).length;
  const toggleDone = (r, el) => window.quickDone(r, el, actions);
  const rowOf = (id) => byId.get(id) || null;
  const openTaskById = (id) => { const r = byId.get(id); if (r) { onOpen(r); return true; } return false; };
  const limit = narrow ? 5 : 6;
  return (
    <>
      <div className={"hm-top" + (feeds.agenda ? "" : " is-single")}>
        <div className="hm-top-main">
          <FocusCard focusRow={focusRow} marked={focus && focus.marked} candidates={candidates}
            actions={actions} onOpen={onOpen} userEmail={userEmail} />
          {narrow && feeds.agenda && <AgendaCard feeds={feeds} onOpenTask={openTaskById} rowOf={rowOf} />}
          <WeekCard board={board} feeds={feeds} hours={hours} onOpen={onOpen} rowOf={rowOf} />
        </div>
        {!narrow && feeds.agenda && <div className="hm-top-side"><AgendaCard feeds={feeds} onOpenTask={openTaskById} rowOf={rowOf} /></div>}
      </div>

      {narrow && top3.length > 0 && (
        <Section title="3 הכי דחופות" className="hm-top3">
          <div className="hm-col-list">
            {top3.map(r => <window.TaskCard key={r.task.id} row={r} onOpen={onOpen} compact onToggleDone={toggleDone} userEmail={userEmail} />)}
          </div>
        </Section>
      )}

      <div className="hm-cols">
        <TaskColumn id="col-today" title="היום" rows={cols.today} limit={limit} empty="אין משימות להיום."
          onOpen={onOpen} onToggleDone={toggleDone} userEmail={userEmail} />
        <TaskColumn id="col-tomorrow" title="מחר" rows={cols.tomorrow} limit={limit} empty="אין משימות למחר."
          onOpen={onOpen} onToggleDone={toggleDone} userEmail={userEmail} />
        <TaskColumn id="col-week" title="השבוע" rows={cols.week} limit={limit} empty="אין משימות השבוע."
          onOpen={onOpen} onToggleDone={toggleDone} userEmail={userEmail}
          footer={undated > 0 && (
            <a className="hm-col-foot" href="#/board" onClick={(e) => { e.preventDefault(); window.go("/board"); }}>
              עוד {undated} משימות פתוחות בלי יעד · מעבר ללוח המלא
            </a>
          )} />
      </div>

      <window.AreaStrip tree={tree} rows={allRows} />
    </>
  );
}

// ───────────────────────────────────────────────────────────
// REVIEW
// ───────────────────────────────────────────────────────────
// «ראיתי» drops a bot task for good: not interesting, or already handled by
// phone or by a mail the bots have not read yet. Deleted after 5 s «ביטול».
function ReviewPage({ inbox, actions, onOpen }) {
  const [isHidden, softRemove] = window.useSoftRemove();
  const shown = inbox.filter(r => !isHidden(r.task.id));
  const seen = (r) => softRemove(r, "הוסר מהאפליקציה", () => actions.deleteTask(r.city.id, r.project.id, r.task.id));
  return (
    <Section title="ממתין לסקירה" sub="חדש מהבוטים" count={shown.length} className="hm-review">
      {!shown.length ? <div className="panel-empty">אין משימות שממתינות לסקירה.</div> : (
        <div className="hm-grid2">
          {shown.map(r => {
            const pending = window.TM.pendingProposals(r.task);
            return (
              <article key={r.task.id} className={"hm-item hm-tone " + toneOf(r)}>
                <button type="button" className="hm-item-title" onClick={() => onOpen(r)}>{rowTitle(r)}</button>
                {pending.length > 0 && <div className="hm-item-sub">הצעת עריכה{pending[0].note ? ": " + pending[0].note : ""}</div>}
                <div className="hm-chips">
                  <window.SourceChip source={r.task.source} />
                  <window.MailChip emails={r.task.emails} />
                </div>
                <div className="hm-actions">
                  {r.task.awaitingReview ? (
                    <>
                      <button className="btn btn-sm btn-ok" onClick={() => {
                        actions.approveTask(r.task.id);
                        window.toastInfo && window.toastInfo("אושר ללוח", r.task.title);
                      }}>לאשר ללוח</button>
                      <button className="btn btn-sm" onClick={() => onOpen(r)}>לערוך</button>
                      <button className="btn btn-sm btn-ghost" title="להוריד מהאפליקציה" onClick={() => seen(r)}>ראיתי</button>
                    </>
                  ) : pending[0] ? (
                    <>
                      <button className="btn btn-sm btn-ok" onClick={() => actions.acceptProposal(r.task.id, pending[0].id)}>קבל הצעה</button>
                      <button className="btn btn-sm" onClick={() => actions.rejectProposal(r.task.id, pending[0].id)}>דחה הצעה</button>
                    </>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </Section>
  );
}

// ───────────────────────────────────────────────────────────
// WAITING
// ───────────────────────────────────────────────────────────
function WaitingPage({ waiting, feeds, actions, onOpen }) {
  const [all, toggle] = useExpand("waiting");
  const [isHidden, softRemove] = window.useSoftRemove();
  waiting = waiting.filter(r => !isHidden(r.task.id));
  const shown = all ? waiting : waiting.slice(0, 5);
  const fromDigest = ((feeds && feeds.info) || []).filter(it => it.section === "waiting" && !it.seenAt)
    .map(it => ({ it, f: window.TM.digestFollowUp(it) }))
    .sort((a, b) => (a.f || "9").localeCompare(b.f || "9"));
  return (
    <>
      <Section title="מחכים לאחרים" count={waiting.length} className="hm-waiting">
        {!waiting.length ? <div className="panel-empty">אין משימות שממתינות לאחרים.</div> : (
          <div className="hm-list">
            {shown.map(r => {
              const f = window.followUpOf(r.task);
              return (
                <article key={r.task.id} className={"hm-item hm-row-item hm-wait-item hm-tone " + toneOf(r)}>
                  <window.ReceivedToggle onToggle={() => window.receiveWaiting(r, actions, softRemove)} />
                  <button type="button" className="hm-item-title" onClick={() => onOpen(r)}>
                    {[r.project.name, window.waitingName(r.task)].filter(Boolean).join(" · ")}
                  </button>
                  <div className="hm-item-sub">{r.task.title}{f ? " · מעקב " + f.label : ""}</div>
                  <div className="hm-chips">
                    {f && f.daysUntil < 0 && <span className="chip chip-late">באיחור</span>}
                    <window.SourceChip source={r.task.source} />
                    <window.MailChip emails={r.task.emails} />
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {waiting.length > 5 && <button type="button" className="hm-more" onClick={toggle}>{all ? "הצג פחות" : `עוד ${waiting.length - 5} ממתינים`}</button>}
      </Section>
      {fromDigest.length > 0 && (
        <Section title="מהדיגסט" sub="ממתינים שזוהו במייל" count={fromDigest.length}>
          <div className="hm-list">{fromDigest.map(({ it, f }) => <WaitLine key={it.id} it={it} followUp={f} feeds={feeds} />)}</div>
        </Section>
      )}
    </>
  );
}

// A digest «waiting» line: who, what, the follow-up date (red once passed),
// and the round check («קיבלתי תשובה») that marks it seen. When the date
// comes with no answer the bridge adds a «לנדנד» task once (nudgedAt).
function WaitLine({ it, followUp, feeds }) {
  const today = window.TM.localISO(new Date());
  const late = followUp && followUp < today;
  const due = followUp && followUp <= today;
  const received = () => {
    feeds.mark(it.id, "");
    undoToast("התקבלה תשובה", it.title, () => feeds.unmark(it.id));
  };
  return (
    <article className={"hm-item hm-row-item hm-wait-item" + (due ? " is-late" : "")}>
      <window.ReceivedToggle onToggle={received} />
      <div className="hm-item-title">{[it.project, it.waitingOn].filter(Boolean).join(" · ") || it.title}</div>
      {(it.project || it.waitingOn) && <div className="hm-item-sub">{it.title}</div>}
      <div className="hm-chips">
        {followUp && <span className={"chip " + (due ? "chip-late" : "chip-status-soft")}>{(late ? "מעקב עבר · " : "מעקב · ") + fmtDayMonth(followUp)}</span>}
        {it.nudgedAt && <span className="chip chip-status-soft">נוצרה משימת נדנוד</span>}
        <window.SourceChip source={it.source} />
        {it.link && <window.MailChip emails={[{ title: it.title, url: it.link }]} />}
      </div>
    </article>
  );
}

// Toast with «ביטול» for 5 (or n) seconds.
function undoToast(title, sub, undo, seconds = 5) {
  let host = document.querySelector(".toast-host");
  if (!host) { host = document.createElement("div"); host.className = "toast-host"; host.setAttribute("role", "status"); document.body.appendChild(host); }
  const el = document.createElement("div");
  el.className = "toast is-info";
  el.innerHTML = '<span class="toast-body"><strong></strong><span></span></span><button type="button" class="toast-undo">ביטול</button>';
  el.querySelector("strong").textContent = title;
  el.querySelector(".toast-body span").textContent = sub || "";
  let done = false;
  el.querySelector(".toast-undo").onclick = () => { if (done) return; done = true; undo(); el.remove(); };
  host.appendChild(el);
  setTimeout(() => { done = true; el.classList.add("is-leaving"); setTimeout(() => el.remove(), 400); }, seconds * 1000);
}

// ───────────────────────────────────────────────────────────
// MONEY
// ───────────────────────────────────────────────────────────
function Amount({ value }) {
  const [shown, setShown] = hUseState(false);
  if (value == null || value === "") return null;
  return (
    <button type="button" className="hm-amount" onClick={(e) => { e.stopPropagation(); setShown(s => !s); }}
      aria-label={shown ? "הסתר סכום" : "הצג סכום"}>
      סכום ₪ {shown ? Number(value).toLocaleString("he-IL") : "—"}
    </button>
  );
}

function MoneyPage({ rows, focusId, onOpen, actions, userEmail }) {
  const narrow = window.useNarrow();
  const kindLabel = (k) => (window.TM.MONEY_KINDS.find(x => x.key === k) || {}).label;
  const cards = rows.map(r => (
    <article key={r.task.id} className={"hm-item hm-card-item hm-tone " + toneOf(r)} role="button" tabIndex={0} onClick={() => onOpen(r)}
      onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOpen(r); }}>
      <div className="hm-item-title">{rowTitle(r)}</div>
      <div className="hm-item-sub">
        {r.task.id === focusId ? "המשימה הגדולה של היום" : firstLine(r.task.notes)}
        {r.task.due && r.urg.bucket === "overdue" ? " · יעד היה " + fmtDayMonth(r.task.due) : ""}
        {" "}<Amount value={r.task.amount} />
      </div>
      <div className="hm-chips">
        <span className="chip chip-money">כסף</span>
        {r.task.moneyKind && <span className={"chip" + (r.task.moneyKind === "sign" ? " chip-late" : "")}>{kindLabel(r.task.moneyKind)}</span>}
        <window.SourceChip source={r.task.source} />
        <window.MailChip emails={r.task.emails} />
      </div>
    </article>
  ));
  return (
    <Section title="כסף ואישורים" count={rows.length} className="hm-money">
      {!rows.length ? <div className="panel-empty">אין פריטי כסף פתוחים.</div>
        : narrow ? <div className="hm-list">{cards}</div> : <Carousel>{cards}</Carousel>}
    </Section>
  );
}

// ───────────────────────────────────────────────────────────
// QUESTIONS
// ───────────────────────────────────────────────────────────
function QuestionsPage({ rows, actions, onOpen }) {
  const [answering, setAnswering] = hUseState(null);
  const [text, setText] = hUseState("");
  const save = (r, answer) => {
    actions.updateTask(r.city.id, r.project.id, r.task.id, { answer, answeredAt: new Date().toISOString(), status: "done" });
    window.toastInfo && window.toastInfo("נשמרה תשובה", r.task.title);
    setAnswering(null); setText("");
  };
  return (
    <Section title="שאלות פתוחות" count={rows.length} className="hm-questions">
      {!rows.length ? <div className="panel-empty">אין שאלות פתוחות.</div> : (
        <div className="hm-list">
          {rows.map((r, i) => (
            <article key={r.task.id} className={"hm-q hm-tone " + toneOf(r)}>
              <div className="hm-q-label">שאלה {i + 1}{r.task.source ? " · מ" + sourceShort(r.task.source) : ""}</div>
              <button type="button" className="hm-q-text" onClick={() => onOpen(r)}>{r.task.title}</button>
              {r.task.notes && <p className="hm-item-sub">{r.task.notes}</p>}
              {r.task.recommendation && (
                <div className="hm-rec"><strong>המלצה · צעד מוצע:</strong> {r.task.recommendation}</div>
              )}
              <div className="hm-actions">
                <button className="btn btn-sm" onClick={() => { setAnswering(r); setText(""); }}>עניתי</button>
                {r.task.recommendation && <button className="btn btn-sm btn-ok" onClick={() => save(r, "התקבלה ההמלצה")}>לקבל המלצה</button>}
              </div>
            </article>
          ))}
        </div>
      )}
      {answering && (
        <window.Modal title="תשובה לשאלה" onClose={() => setAnswering(null)}
          footer={<>
            <button className="btn btn-primary" disabled={!text.trim()} onClick={() => save(answering, text.trim())}>שמירה</button>
            <button className="btn" onClick={() => setAnswering(null)}>ביטול</button>
          </>}>
          <p className="hm-item-sub">{answering.task.title}</p>
          <div className="field"><textarea autoFocus value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} /></div>
        </window.Modal>
      )}
    </Section>
  );
}

// ───────────────────────────────────────────────────────────
// INFO + TENDERS (info items feed)
// ───────────────────────────────────────────────────────────
function InfoItem({ it, feeds, onToTask, tender }) {
  const href = window.TM.mailHref(it.link);
  const seen = (decision) => {
    feeds.mark(it.id, decision);
    undoToast(decision === "relevant" ? "סומן כרלוונטי" : decision === "not_relevant" ? "סומן כלא רלוונטי" : "סומן כנצפה", it.title, () => feeds.unmark(it.id));
  };
  const late = tender && it.deadline && it.deadline < window.TM.localISO(new Date());
  const statusCls = /לא לגשת/.test(it.status || "") ? " chip-late" : " chip-status-soft";
  return (
    <article className="hm-item hm-card-item">
      <div className="hm-item-title">
        {tender && href ? <a href={href} target="_blank" rel="noopener noreferrer">{[it.project, it.title].filter(Boolean).join(" · ")}</a>
          : [it.project, it.title].filter(Boolean).join(" · ")}
      </div>
      {tender && (
        <div className="hm-item-sub">{[it.note, it.deadline && "הגשה " + fmtDayMonth(it.deadline)].filter(Boolean).join(" · ")}</div>
      )}
      <div className="hm-chips">
        {tender && it.status && <span className={"chip" + statusCls}>{/לא לגשת/.test(it.status) ? "המלצה: " + it.status : it.status}</span>}
        {late && <span className="chip chip-late">עבר המועד</span>}
        <window.SourceChip source={it.source} />
        {href && !tender && <window.MailChip emails={[{ title: it.title, url: it.link }]} />}
        {href && tender && <window.MailChip emails={[{ title: it.title, url: it.link }]} />}
        <span className="hm-sec-spacer" />
        {tender ? (
          <>
            <button className="btn btn-sm" onClick={() => { seen("relevant"); onToTask && onToTask(it); }}>רלוונטי</button>
            <button className="btn btn-sm" onClick={() => seen("not_relevant")}>לא רלוונטי</button>
          </>
        ) : (
          <>
            {onToTask && <button className="btn btn-sm btn-ghost" onClick={() => onToTask(it)}>הפוך למשימה</button>}
            <button className="btn btn-sm" onClick={() => seen("")}>ראיתי</button>
          </>
        )}
      </div>
    </article>
  );
}

function InfoPage({ feeds, onToTask }) {
  const narrow = window.useNarrow();
  const [all, toggle] = useExpand("info");
  const [recent, setRecent] = hUseState(false);
  const items = (feeds.info || []).filter(it => it.section === "info");
  const unseen = items.filter(it => !it.seenAt);
  const seenRecent = items.filter(it => it.seenAt && Date.now() - new Date(it.seenAt).getTime() < 7 * 86400000);
  const shown = all ? unseen : unseen.slice(0, 5);
  const markAll = () => {
    if (!confirm(`לסמן ${unseen.length} פריטים כנצפו?`)) return;
    const ids = unseen.map(it => it.id);
    ids.forEach(id => feeds.mark(id, ""));
    undoToast("סומנו כנצפו", ids.length + " פריטים", () => ids.forEach(id => feeds.unmark(id)), 10);
  };
  const cards = shown.map(it => <InfoItem key={it.id} it={it} feeds={feeds} onToTask={onToTask} />);
  return (
    <Section title="לידיעה" sub="נשאר עד שתסמן «ראיתי»" count={unseen.length} className="hm-info"
      actions={unseen.length > 1 && <button className="btn btn-sm btn-ghost" onClick={markAll}>סמן הכל כנצפה</button>}>
      {!unseen.length ? <div className="panel-empty">אין פריטים לקריאה.</div> : (
        <div className={all ? "hm-scroll" : ""}>{narrow || all ? <div className="hm-list">{cards}</div> : <Carousel>{cards}</Carousel>}</div>
      )}
      {unseen.length > 5 && <button type="button" className="hm-more" onClick={toggle}>{all ? "הצג פחות" : `עוד ${unseen.length - 5} פריטים לקריאה`}</button>}
      {seenRecent.length > 0 && <button type="button" className="linkish hm-recent" onClick={() => setRecent(true)}>נצפו לאחרונה ({seenRecent.length})</button>}
      {recent && (
        <window.Modal title="נצפו ב-7 הימים האחרונים" onClose={() => setRecent(false)}
          footer={<button className="btn" onClick={() => setRecent(false)}>סגירה</button>}>
          <ul className="hm-pick">
            {seenRecent.map(it => (
              <li key={it.id}><span>{[it.project, it.title].filter(Boolean).join(" · ")}</span>
                <button className="btn btn-sm" onClick={() => feeds.unmark(it.id)}>החזר</button></li>
            ))}
          </ul>
        </window.Modal>
      )}
    </Section>
  );
}

function TendersPage({ feeds, onToTask }) {
  const items = (feeds.info || []).filter(it => it.section === "tenders" && !it.seenAt)
    .sort((a, b) => String(a.deadline || "9999").localeCompare(String(b.deadline || "9999")));
  const fresh = items.filter(it => it.digestAt && it.firstSeenInDigestAt === it.digestAt).length;
  return (
    <Section title="מכרזים" sub={fresh ? `כולל ${fresh} חדשים מהדוח של מיכל` : ""} count={items.length} className="hm-tenders">
      {!items.length ? <div className="panel-empty">אין מכרזים פתוחים.</div> : (
        <div className="hm-list">{items.map(it => <InfoItem key={it.id} it={it} feeds={feeds} onToTask={onToTask} tender />)}</div>
      )}
    </Section>
  );
}

// ───────────────────────────────────────────────────────────
// DATES
// ───────────────────────────────────────────────────────────
function DatesPage({ feeds }) {
  const todayIso = window.TM.localISO(new Date());
  const until = window.TM.addDaysISO(todayIso, 14);
  const items = (feeds.dates || []).filter(d => d.date >= todayIso && d.date <= until).sort((a, b) => a.date.localeCompare(b.date));
  const MONTH = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];
  return (
    <Section title="תאריכים אישיים" count={items.length} className="hm-dates">
      {!items.length ? <div className="panel-empty">אין תאריכים קרובים.</div> : (
        <ul className="hm-dates-list">
          {items.map(d => {
            const [, m, day] = d.date.split("-").map(Number);
            const Tag = d.htmlLink ? "a" : "div";
            return (
              <li key={d.id}>
                <Tag className={"hm-date-row" + (d.date === todayIso ? " is-today" : "")}
                  {...(d.htmlLink ? { href: d.htmlLink, target: "_blank", rel: "noopener noreferrer" } : {})}>
                  <span className="hm-date-badge"><b>{day}</b><small>{MONTH[m - 1]}</small></span>
                  <span><span className="hm-item-title">{d.name}</span><span className="hm-item-sub">{d.note}</span></span>
                </Tag>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

// ───────────────────────────────────────────────────────────
// Correction reason (phase 5). Editing the content of a bot task still in
// review needs a reason; it goes to the bridge with Yossi's ID token and is
// recorded in corrections. Marks only (focus, money, answer, waiting, mail)
// save directly. Used by the home pages and the board.
// ───────────────────────────────────────────────────────────
const CORRECTION_KINDS = [["wording", "ניסוח"], ["date", "תאריך"], ["owner", "אחראי"], ["scope", "היקף"], ["duplicate", "כפילות"], ["other", "אחר"]];
const MARK_KEYS = new Set(["focusDate", "firstStep", "money", "moneyKind", "amount", "answer", "answeredAt", "waitingOn", "waitingFollowUp", "emails"]);

function correctionDiff(task, fields) {
  const out = {};
  for (const k of Object.keys(fields || {})) {
    if (JSON.stringify(fields[k] ?? "") !== JSON.stringify(task[k] ?? "")) out[k] = fields[k];
  }
  return out;
}
function needsCorrection(task, changed) {
  const bot = window.TM.isBotSourceKey && window.TM.isBotSourceKey(task.source);
  return !!(task.awaitingReview && bot && Object.keys(changed).some(k => !MARK_KEYS.has(k)));
}
const CORRECTION_ERRORS = {
  no_bridge: "כתובת הגשר עוד לא הוגדרה באפליקציה.",
  signed_out: "צריך להיות מחובר.",
  unauthorized: "הגשר לא זיהה את החשבון.",
  network: "אין חיבור לגשר. נסה שוב.",
};

function useCorrectionGate() {
  const [pending, setPending] = hUseState(null);
  const [kind, setKind] = hUseState("wording");
  const [reason, setReason] = hUseState("");
  const [busy, setBusy] = hUseState(false);
  // saveDirect: the normal save; onDone: close the editor after a correction.
  const gate = (task, fields, saveDirect, onDone) => {
    const changed = correctionDiff(task, fields);
    if (!needsCorrection(task, changed)) { saveDirect(); return true; }
    if (changed.status === "done") delete changed.status;
    setPending({ task, changed, onDone }); setKind("wording"); setReason("");
    return false;
  };
  const submit = async () => {
    if (!window.tmCorrectTask) return;
    setBusy(true);
    const res = await window.tmCorrectTask(pending.task, pending.changed, { kind, reason: reason.trim() });
    setBusy(false);
    if (!res || !res.ok) {
      window.toastInfo && window.toastInfo("לא נשמר", CORRECTION_ERRORS[res && res.code] || ("הגשר החזיר: " + ((res && res.code) || "שגיאה")));
      return;
    }
    window.toastInfo && window.toastInfo("נשמר עם סיבת תיקון", pending.task.title);
    const done = pending.onDone;
    setPending(null);
    if (done) done();
  };
  const modal = pending && (
    <window.Modal title="סיבת תיקון" onClose={() => setPending(null)}
      footer={<>
        <button className="btn btn-primary" disabled={busy || !reason.trim()} onClick={submit}>{busy ? "שומר…" : "שמירה"}</button>
        <button className="btn" onClick={() => setPending(null)}>ביטול</button>
      </>}>
      <p className="hm-item-sub">המשימה של בוט ועדיין בסקירה. התיקון יירשם כדי שהבוט ילמד ממנו.</p>
      <div className="field">
        <label htmlFor="corr-kind">סוג התיקון</label>
        <select id="corr-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          {CORRECTION_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="corr-reason">מה היה לא נכון</label>
        <textarea id="corr-reason" autoFocus maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </window.Modal>
  );
  return [gate, modal];
}

// ───────────────────────────────────────────────────────────
// Root of the home pages
// ───────────────────────────────────────────────────────────

function HomeView({ page, data, actions, userEmail, feeds, onQuickAdd }) {
  const [editing, setEditing] = hUseState(null);
  const tree = hUseMemo(() => window.visibleTree(data, userEmail), [data, userEmail]);
  const allRows = hUseMemo(() => window.boardRows(data, userEmail), [data, userEmail]);
  const board = allRows.filter(window.isBoardRow);
  const inbox = allRows.filter(window.isInboxRow);
  const waiting = allRows.filter(window.isWaitingRow);
  const money = board.filter(r => window.isOpenRow(r) && r.task.money === true);
  const questions = hUseMemo(() => window.questionRows(data, userEmail), [data, userEmail])
    .filter(r => r.task.status !== "done" && !r.task.awaitingReview);
  const focus = window.TM.focusTaskOf(board.map(r => r.task), window.TM.localISO(new Date()));

  // Editing a bot task still in review needs a correction reason (bridge).
  const [gateSave, correctionModal] = useCorrectionGate();
  const onSave = (fields) => {
    const r = editing;
    if (gateSave(r.task, fields, () => actions.updateTask(r.city.id, r.project.id, r.task.id, fields), () => setEditing(null))) setEditing(null);
  };
  const toTask = (it) => onQuickAdd({ title: [it.project, it.title].filter(Boolean).join(" · "), emails: it.link ? [{ title: it.title, url: it.link }] : [], onSaved: () => feeds.mark(it.id, "") });

  let body;
  if (page === "review") body = <ReviewPage inbox={inbox} actions={actions} onOpen={setEditing} />;
  else if (page === "waiting") body = <WaitingPage waiting={waiting} feeds={feeds} actions={actions} onOpen={setEditing} />;
  else if (page === "money") body = <MoneyPage rows={money} focusId={focus && focus.task.id} actions={actions} onOpen={setEditing} userEmail={userEmail} />;
  else if (page === "questions") body = <QuestionsPage rows={questions} actions={actions} onOpen={setEditing} />;
  else if (page === "info" && feeds.info) body = <InfoPage feeds={feeds} onToTask={toTask} />;
  else if (page === "tenders" && feeds.info) body = <TendersPage feeds={feeds} onToTask={toTask} />;
  else if (page === "dates" && feeds.dates) body = <DatesPage feeds={feeds} />;
  else body = <HomePage board={board} allRows={allRows} tree={tree} feeds={feeds} actions={actions} onOpen={setEditing} userEmail={userEmail} />;

  return (
    <div className={"hm hm-page-" + page}>
      <PageHead page={PAGE_META[page] ? page : "home"} feeds={feeds} />
      <DigestStrip feeds={feeds} />
      {body}
      {correctionModal}
      {editing && (
        <window.TaskModal
          task={editing.task}
          context={{ area: editing.area, city: editing.city, project: editing.project }}
          projectTasks={editing.project.tasks}
          onClose={() => setEditing(null)}
          onSave={onSave}
          onApprove={() => actions.approveTask(editing.task.id)}
        />
      )}
    </div>
  );
}

function homeCounts(data, userEmail, feeds) {
  if (!data) return {};
  const rows = window.boardRows(data, userEmail);
  const board = rows.filter(window.isBoardRow);
  const open = board.filter(window.isOpenRow);
  const info = (feeds && feeds.info) || [];
  return {
    review: rows.filter(window.isInboxRow).length,
    waiting: rows.filter(window.isWaitingRow).length,
    money: open.filter(r => r.task.money === true).length,
    questions: window.questionRows(data, userEmail).filter(r => r.task.status !== "done" && !r.task.awaitingReview).length,
    info: info.filter(it => it.section === "info" && !it.seenAt).length,
    tenders: info.filter(it => it.section === "tenders" && !it.seenAt).length,
  };
}

Object.assign(window, { undoToast, useCorrectionGate, correctionDiff, needsCorrection, HomeView, BottomNav, useFeeds, homeCounts, HOME_NAV, PAGE_META, agendaFromDocs });
