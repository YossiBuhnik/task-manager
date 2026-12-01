# Bot-write bridge (PR2)

Apps Script Web App that is the **only** write point for bots. Do not deploy until Yossi approves. This folder has no secrets.

## Files

- `logic.js` — pure validation, authorization, idempotency, rate limit. Tests load this in Node. In Apps Script, add it as **Logic.gs** so `TMBridge` is a global.
- `Code.gs` — `doPost`, Firestore REST (per-task docs, idempotency, audit), optional `drainDriveQueue`.
- `feeds.js` — pure digest-import logic (stable item ids, what to create / refresh). Tests load it in Node. In Apps Script, add it as **FeedsLogic.gs** so `TMFeeds` is a global.
- `Feeds.gs` — `importDigests` (15-minute trigger): reads the newest `<bot>-YYYY-MM-DD-HHMM.json` per bot in the digest folder and writes `teams/main/digests/{bot}` and `teams/main/infoItems/{id}`. Never writes Yossi's seen marks, never deletes.

## Script Properties (names only)

- `AGENDA_CALENDARS` (optional) — calendars for the agenda snapshot, default `tsk=primary,tasks=משימות`.


| Property | Purpose |
|---|---|
| `BOT_TOKENS` | JSON map `{ "<token>": { "source": "<source>", "name": "<bot>" } }` |
| `FIREBASE_SA_JSON` | Service-account JSON. Never log or commit. |
| `FIREBASE_PROJECT_ID` | Firebase project id |
| `RATE_LIMIT` | Optional; default 60 requests per token per minute |
| `MIGRATION_DONE` | `"true"` only after an approved migration and Yossi's approval |
| `DRIVE_QUEUE_FOLDER_ID` | Optional; folder for `drainDriveQueue` |
| `DIGEST_FOLDER_ID` | Folder with the bots' digest JSON files (AIOS-bot-reports), for `importDigests` |

Deployment after approval: Execute as me (`yossib@tskeng-il.co.il`); Who has access: Anyone. Protection is the per-bot token plus the rate limit.

## Safe pre-migration behaviour

Until `MIGRATION_DONE` is `"true"`, the bridge **refuses** writes with body `code: "migration_pending"` (logical 403). It does **not** write the legacy `teams/main.state` blob (that is the overwrite risk). Existing writers keep using their current paths until they are frozen for the migration window, then converted onto this bridge after the flag is set.

After the flag is on, writes go only to `teams/main/tasks/{id}` (plus idempotency and audit). The blob is never modified here.

## How clients read a response

The live Apps Script web app returns **HTTP 200** for every contract error. Clients MUST decide by the JSON body `code` (`migration_pending`, `unauthorized`, `forbidden`, `invalid`, `conflict`, `rate_limited`, and the rest), not by the HTTP status line. The numbers in `BOT-WRITE-SPEC.md` §10 are logical statuses for that `code`.

`POST /exec` answers **302** to a `googleusercontent` echo URL. Follow it with **GET** (default `urllib` and `fetch` behaviour). Do not re-POST the body.

An idempotency key names one intended write, not a day. Same key + same payload is the cached result; same key + a different payload is `conflict`. Use `<source>:<run-or-message-id>:<item-index-or-id>:<op>`, with the run id stable across retries of that batch and new for a new batch. A key that includes only the date and the new due (`…:setDue:<due>`) drops A→B→A on the same day.

## Converting `tasks_app.py` (do not edit the live script in this PR)

Today, on Joe's box (`/home/box/tools/tasks_app.py`):

- `export` reads `teams/main.state` and prints open tasks.
- `apply FILE.json [--dry-run]` takes `{ markDone, setDue, addTasks }`, runs a transaction on the **blob**, backs up to `/home/box/tools/tasks_backups`, logs, supports dry-run.
- It uses the secret named `FIREBASE_TASKS_SA_JSON` (never read or print it).

Conversion (after an approved migration, on Joe's box, not in this repo):

1. Freeze `apply` for the migration window (export / backup may stay).
2. Point `apply` at `bot_client.py` with the **Joe token** and `source: "joe"`: each `addTasks` item becomes `add_task(...)`, each id in `markDone` becomes `mark_done(id)`, each `setDue` item becomes `set_due(id, due)`. Keep `--dry-run` (build the requests, do not POST). Generate a stable `idempotency_key` per item (for example `joe:apply:<backup-stamp>:<op>:<id-or-title-hash>`).
3. Keep local backups and the log. Stop all `transaction.update` of `state` and stop using the service account for writes.
4. After cut-over, `export` should list open tasks from the per-task collection (read-only) rather than the blob. A new export op on the bridge is out of scope; a read against `teams/main/tasks` is enough if it is approved. Do not give the converter a standing SA write.
5. Once the converted script is verified, remove leftover direct SA writes. Unfreeze only onto this endpoint.

The client hook `on_queue_fallback` may enqueue a Drive file in `task-manager-updates` if a live POST is exhausted; the 5-minute `drainDriveQueue` trigger will pick it up.

## «גשר משימות»

The legacy Apps Script is «גשר משימות». Its triggers were deleted for the freeze. Only `exportTasks` is restored afterwards.

## Shaked

`shaked` (שקד · ראש מטה) is a bot source, not an admin. It gets its own entry in the `BOT_TOKENS` Script Property (`source: "shaked"`). Do not commit token values. Shaked writes only when Yossi asks. Tasks it creates are stored with `awaitingReview: true`. It cannot `markDone`, `approveTask`, or edit another bot's task.

## Clients

- `../bot-client.js` and `../bot_client.py` — one method per op, auto `idempotencyKey`, retries with the **same** key, optional Drive-queue fallback hook.

## Migration closure conditions

Migration is not closed, and `MIGRATION_DONE` stays unset, until all of these are true:

- (a) The `applyUpdates` / `updates-*.json` path is frozen, not deleted (Yossi, 24/11/2026). The switch is `APPLY_FROZEN` in Joe's `tasks_app.py` (outside this repo). It is turned on at migration step 6 (freeze writers) and stays on. Files stay in place as a backup for 2 weeks from the migration date. Deletion only with Yossi's explicit approval then.
- (b) The Drive queue is paused, or it is drained only through this bridge.
- (c) The legacy Apps Script «גשר משימות» had its triggers deleted for the freeze. Only `exportTasks` is restored afterwards.
- (d) `tasks_app.py` is converted onto this bridge.

Until then there is not a single write path.

## עדכון הגשר אחרי מיזוג - מדריך ליוסי

אחרי כל מיזוג שמשנה את `bridge/logic.js` צריך לעדכן את הגשר ב-Apps Script. בעדכון רגיל מחליפים רק את Logic.gs. את Code.gs ואת Script Properties לא נוגעים, אלא אם ה-PR אומר במפורש אחרת. זה לוקח בערך 5 דקות.

1. פותחים בדפדפן, כשאתה מחובר ל-GitHub: https://github.com/YossiBuhnik/task-manager/blob/main/bridge/logic.js
2. לוחצים על הכפתור Copy raw file מעל הקוד, בצד ימין (אייקון של שני ריבועים). כל הקוד מועתק.
3. פותחים את פרויקט הגשר ב-https://script.google.com.
4. ברשימת הקבצים משמאל לוחצים על Logic.gs. לא על Code.gs.
5. מסמנים את כל התוכן (Ctrl+A), מדביקים (Ctrl+V), ושומרים (Ctrl+S או אייקון הדיסקט). אם מופיעה שגיאה אדומה, עוצרים ושולחים צילום מסך לעידו.
6. לוחצים למעלה מימין על Deploy ואז על Manage deployments.
7. בוחרים את הפרסום הקיים (Web app) ולוחצים על העיפרון (Edit). לא ללחוץ על New deployment, כי זה יוצר כתובת חדשה.
8. בתפריט Version בוחרים New version. שאר ההגדרות נשארות כמו שהן. בתיאור אפשר לכתוב מה השתנה.
9. לוחצים Deploy ואז Done. הכתובת שמסתיימת ב-`/exec` נשארת אותו דבר, ואין צורך לעדכן את הבוטים.
10. בדיקה: פותחים את כתובת ה-`/exec` בדפדפן. אמור להופיע `use POST`. אם זה מה שמופיע, סיימת.

אם משהו נראה אחרת ממה שכתוב כאן, עוצרים ושולחים צילום מסך לעידו.

## הרצת ההסבה - מדריך ליוסי

ההסבה מעתיקה את המשימות מתוך `teams/main.state` אל `teams/main/tasks/{id}`. המפתח של Firebase נשאר ב-Apps Script. את הבלוג עצמו לא משנים.

הפעם מעדכנים גם את Code.gs (הפונקציות `migrationDryRun` ו-`migrationRun`), לא רק את Logic.gs. אחרי ההדבקה עושים New version כמו במדריך למעלה.

1. Dry run: בתפריט Run בוחרים `migrationDryRun`. ב-Execution log מופיעות רק ספירות וקודי בעיה (למשל `missing-id` ומזהה), בלי כותרות ובלי הערות. נוצר Script Property בשם `MIGRATION_DRYRUN` עם hash של הבלוג והספירות. אין כתיבה ל-Firestore.
2. Freeze: מקפיאים כותבים לפני הריצה, לפי שלב 6. `APPLY_FROZEN` ב-`tasks_app.py` ותור ה-Drive. הטריגרים של «גשר משימות» נמחקו. אחרי ההקפאה מחזירים רק את `exportTasks`. אם מישהו כותב לבלוג אחרי ה-dry run, הריצה תיעצר.
3. Run: בתפריט Run בוחרים `migrationRun`. אם הלוג אומר `missing_dry_run` או `hash_mismatch`, מריצים שוב dry run ואז שוב את הריצה. אם הלוג אומר `migration_done`, ההסבה כבר סומנה ולא רצה שוב.

הצלחה בלוג: שורה `written=… skipped=… failed=0`. נוצר `MIGRATION_RESULT` עם אותם מספרים וה-hash. מסמך נכתב רק אם אין עדיין מסמך עם אותו id (קיים נספר ב-skipped). `teams/main.state` לא משתנה. `MIGRATION_DONE` לא מופעל לבד. אחרי בדיקה ידנית מגדירים אותו ל-`true`.

## פרסום חוקי Firestore - מדריך ליוסי

הקובץ הוא `firestore.rules` בריפו. הוא עדיין לא חי בפרויקט עד שלוחצים Publish. אם המסך ריק והכותרת אומרת שגיאה, מפרסמים שוב את הקובץ מ-main: האזנה לכל `teams/main/tasks` מותרת רק ליוסי, בלי תנאי על השדות של כל משימה.

לפני Publish: ההסבה כבר רצה ו-`MIGRATION_DONE` הוא `true`. מפרסמים את החוקים לפני שהאפליקציה עם `readLegacyBlob: false` נטענת אצל המשתמשים. החוקים שחיים עכשיו מאפשרים רק את המסמך `teams/main`, לא את האוסף `teams/main/tasks`. בלי החוקים החדשים האפליקציה לא תקרא משימות. הגשר לא נחסם: הוא כותב עם חשבון השירות, והחוקים לא חלים עליו. לא מוחקים את הבלוג.

1. נכנסים ל-Firebase Console → Firestore Database → הלשונית Rules.
2. פותחים https://github.com/YossiBuhnik/task-manager/blob/main/firestore.rules ולוחצים Copy raw file.
3. מוחקים את מה שיש בתיבה, מדביקים את כל הקובץ (כולל שורות ההערה), ולוחצים Publish.
4. בדיקה: נכנסים לאפליקציה ורואים את המשימות. אם מופיע permission denied, עוצרים ולא ממשיכים.

ביטול: באותה לשונית Rules פותחים את ההיסטוריה, בוחרים את הגרסה הקודמת, ולוחצים Publish. אם האפליקציה כבר על הדגל החדש והמסך ריק, מחזירים ב-`firebase-config.js` את `readLegacyBlob` ל-`true` ומעלים שוב. הבלוג נשאר במקום.

## הפעלת «לידיעה» ו«מכרזים» - מדריך ליוסי (פעם אחת, אחרי מיזוג שלב 3)

1. בפרויקט הגשר ב-https://script.google.com מוסיפים שני קבצים (פלוס ליד Files, ואז Script):
   - `FeedsLogic` — מדביקים את התוכן של https://github.com/YossiBuhnik/task-manager/blob/main/bridge/feeds.js
   - `Feeds` — מדביקים את התוכן של https://github.com/YossiBuhnik/task-manager/blob/main/bridge/Feeds.gs
2. Project Settings ← Script Properties ← Add script property: שם `DIGEST_FOLDER_ID`, ערך: המזהה של התיקייה AIOS-bot-reports (החלק שאחרי `folders/` בכתובת התיקייה בדרייב).
3. בורר הפונקציות למעלה: `importDigests` ← Run. בפעם הראשונה Google מבקש אישור גישה לדרייב: מאשרים עם החשבון של TSK.
4. ב-Executions צריכה להופיע שורה כמו `digest michal created=… updated=… skipped=…` (מספרים בלבד).
5. בורר הפונקציות: `installFeedTriggers` ← Run. מעכשיו הייבוא רץ כל 15 דקות.
6. מפרסמים את חוקי Firestore החדשים לפי «פרסום חוקי Firestore» למעלה.
7. באפליקציה מופיעים בסרגל התחתון «לידיעה» ו«מכרזים». אם לא: לרענן את הדף.

## הפעלת סדר היום והתאריכים מהיומן - מדריך ליוסי (פעם אחת, אחרי מיזוג שלב 4)

1. בפרויקט TSK Tasks Bridge מוסיפים שני קבצים (פלוס ליד Files, ואז Script):
   - `AgendaLogic` — מדביקים את https://github.com/YossiBuhnik/task-manager/blob/main/bridge/agenda.js
   - `Agenda` — מדביקים את https://github.com/YossiBuhnik/task-manager/blob/main/bridge/Agenda.gs
2. משמאל, ליד Services לוחצים פלוס, בוחרים Google Calendar API, ולוחצים Add. המזהה נשאר `Calendar`.
3. Save. לוחצים משמאל על Agenda.gs, בוחרים `syncAgendaNow` ולוחצים Run. Google יבקש אישור גישה ליומן: מאשרים עם חשבון TSK.
4. ב-Execution log צריכה להופיע שורה כמו `agenda days=8 events=… dates=… calendars=2` (מספרים בלבד). אם כתוב `failed=1`, אחד היומנים לא נמצא לפי השם.
5. בוחרים `installAgendaTrigger` ולוחצים Run. מעכשיו הסנכרון רץ כל 15 דקות בין 06:00 ל-22:00.
6. מפרסמים את חוקי Firestore החדשים לפי «פרסום חוקי Firestore» למעלה.
7. באפליקציה (אחרי רענון) מופיעים «היום וקדימה» בדף הבית, אירועים ב«מחר והשבוע», ו«תאריכים» בסרגל התחתון אם יש ימי הולדת ב-14 הימים הקרובים.

## סיבת תיקון מהאפליקציה - מדריך ליוסי (פעם אחת, אחרי מיזוג שלב 5)

עריכה של משימת בוט שעדיין בסקירה נשלחת מהאפליקציה לגשר, עם סיבה ועם טוקן ההתחברות שלך (לא נשמר ולא נרשם בלוג). הגשר מקבל מהטוקן הזה רק `updateTask` ו-`setDue`, ורק מ-yossib@tskeng-il.co.il.

1. בפרויקט TSK Tasks Bridge מחליפים את התוכן של **Logic.gs** ב-`bridge/logic.js` מ-main, ואת התוכן של **Code.gs** ב-`bridge/Code.gs` מ-main. Save.
2. Deploy ← Manage deployments ← העיפרון ← Version: New version ← Deploy. הכתובת שמסתיימת ב-`/exec` נשארת אותו דבר.
3. את הכתובת הזו (`/exec`) שולחים לשקד. היא נכנסת ל-`window.BRIDGE_URL` ב-`firebase-config.js` (לא סוד: כתיבה דורשת טוקן של בוט או את ההתחברות שלך).
4. בדיקה: באפליקציה פותחים משימת בוט בסקירה, משנים כותרת ושומרים. נפתחת «סיבת תיקון». ממלאים ושומרים. הכותרת מתעדכנת, והתיקון מופיע ב-`listCorrections` של הבוט.
