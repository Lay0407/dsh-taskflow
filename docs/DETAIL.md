# TaskFlow · User Guide

TaskFlow brings a lightweight to-do list into DeepSeek Harness: **capture tasks in plain language in chat, then review, schedule and check them off in the sidebar panel or the web panel** — both read and write the same local data file. The plugin list, sidebar entry, panel title and docs all use the single name **TaskFlow / 任务流**.

## Quick start

1. Make sure **TaskFlow** is enabled on the Plugins page (restart DSH once after first enabling it).
2. Type a sentence in chat, for example:

   > Tomorrow 3pm product review #work @work, remind me 15 minutes before

   The agent calls `taskflow_quick_add`, which parses the title, date/time, tags, list, and reminder into a task. **You do not have to say “add this to my to-dos”** — when a message mentions something to do, a deadline or a reminder, the agent proactively records it and confirms in one line; say “undo that” to remove it.
3. Click **TaskFlow** in the sidebar, or open the standalone panel at `http://127.0.0.1:13090` in a browser.

![Today view: views and lists on the left, tasks in the middle, task details in a side drawer](img/panel-today.webp)

## Using it in chat

You never need to name a tool or say “add a to-do”; the plugin contributes a guidance section to the system prompt so the agent calls `taskflow_*` on its own:

| Say something like | What happens |
|---|---|
| Send the weekly report tomorrow at 3pm #work @work | Natural-language capture: date, time, tags and list in one pass |
| Remember to renew the membership before Friday | Proactively recorded to Inbox due Friday, even without the word “to-do” |
| Today what's on my plate? | Today view: overdue, due today, in progress |
| What does this Friday to next Tuesday look like? | Tasks aggregated over a date range |
| Mark "product review" as done | Completes the task; recurring tasks spawn the next occurrence |
| Add two subtasks to "write the weekly report" | Add / toggle / remove subtasks |
| Start a 45-minute focus on "write the weekly report" | Start focus linked to the task; finish or abandon from chat |
| Check in on my daily reading habit | Create habits, check in, count streaks |
| Today's briefing | Completed-today count, overview, pending habits, focus minutes |

> Set `promptGuidance` to `false` to turn off proactive capture; explicit requests still work.

## Web panel

The sidebar panel and `http://127.0.0.1:13090` are the same interface (the sidebar loads it from the same-origin route `/__taskflow/` served by DSH, so remote / domain access works too):

- **Sidebar**: Today / Calendar / Planned / All / Completed / Trash views plus lists for filtering.
- **Center**: natural-language quick add, tasks grouped by Overdue / Today / Tomorrow; the Today view also shows the focus timer and habit strip.
- **Detail drawer**: click any task to edit title, description, priority, list, due date/time, tags, subtasks, start a focus session on it, or complete/delete it.

![Task detail drawer: edit fields, manage subtasks, complete or delete](img/panel-detail.webp)

Quick add understands dates (today / tomorrow / specific dates), times, priorities, `#tags`, `@lists`, recurrence rules, reminders, and estimated pomodoros.

On small screens the layout switches to horizontal view tabs, a drawer sidebar, and a bottom detail sheet:

![Mobile today view](img/panel-mobile.webp)

### Calendar view

- **Calendar** in the sidebar shows a month grid starting on Monday: each day lists up to three tasks due that date (`+N` beside the date number for more), priority color bars, overdue highlighted, completed struck through. On small screens cells collapse to colored dots with the full agenda below.
- `‹ ›` switches months and **Today** jumps back; clicking anywhere in a cell (task chip, `+N`, or blank space, including leading/trailing days) selects that date and lists its agenda below.
- Clicking a task chip inside a cell also opens that task's detail drawer right away, so dates, times, or completion are one click away.
- The input box adds a task straight to the selected date (Enter to save); clicking an agenda task opens its detail drawer.

## Focus and habits

The Today view opens with a combined focus and habit strip:

1. Click **Start focus**: pick an optional task and a duration (15 / 25 / 45 / 60 minutes, default `pomodoroMinutes`). You can also click **Focus on this task** at the bottom of any task's detail drawer.
2. While running, the strip turns into a countdown (e.g. `24:31`) with the linked task title. **Finish** records elapsed minutes and credits the linked task; **Abandon** marks the session interrupted without credit.
3. Reaching zero completes the session automatically. Today's total minutes appear in the strip; task rows show `focus done/planned`.
4. Focus also works from chat: “start a 45-minute focus on …”, “finish focus”, “abandon focus”.
5. Habits: click a habit chip to check in for today (click again to undo); click **New** to create one with a name and daily / weekly / monthly cadence.

> The countdown runs while the panel is open; closing the panel loses nothing and re-opening continues from the original start time, but no system notification is raised.

## Recurrence and reminders

- Recurrence supports **daily / weekly (with weekdays) / monthly / yearly**, with intervals, an until date, and a remaining count.
- Timed tasks raise reminders `reminderLeadMinutes` early through the `taskflow/reminder-due` event.

## Data and privacy

- Everything is stored locally in `~/.dsh/taskflow/tasks.json` (configurable via `dataDir`), written through a serial queue with atomic replace and a `.bak` backup.
- The sidebar panel rides DSH's own web server and browser login (`/__taskflow/`, limited to signed-in / paired browser sessions); the standalone panel listens only on `127.0.0.1:13090` and rejects cross-origin requests. The plugin makes no outbound network calls, collects no telemetry, and needs no account.
- To back up or migrate, just copy the JSON file.

## FAQ

**The sidebar has no TaskFlow entry.** Make sure DSH was restarted and TaskFlow is enabled on the Plugins page.

**The sidebar panel is blank.** The sidebar loads `/__taskflow/` from the current origin first (registered on DSH's web server and started/stopped with DSH); on Desktop it falls back to `http://127.0.0.1:13090` if the same-origin route is unavailable. The fallback needs `webPanel` enabled (default); if disabled, run `npm run ui` (or `dsh-taskflow-ui`) manually.

**Change the standalone panel port.** Update `webPanelPort` in the plugin config; it only affects the local `127.0.0.1` fallback / standalone use, not the same-origin sidebar route.

**The sidebar panel fails on a phone or via a domain.** Update to 0.3.0 or later and restart DSH: the panel now loads over the same-origin route instead of jumping to the host-only `127.0.0.1:13090`.

**Sync across devices.** TaskFlow is local-only; you may place the data directory in a synced folder, but avoid concurrent writes.
