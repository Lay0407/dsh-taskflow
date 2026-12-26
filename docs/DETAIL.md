# TaskFlow · User Guide

TaskFlow brings a lightweight to-do list into DeepSeek Harness: **capture tasks in plain language in chat, then review and check them off in the sidebar panel or the standalone web panel** — both read and write the same local data file.

## Quick start

1. Make sure **TaskFlow** is enabled on the Plugins page (restart DSH once after first enabling it).
2. Type a sentence in chat, for example:

   > Tomorrow 3pm product review #work @work, remind me 15 minutes before

   The agent calls `taskflow_quick_add`, which parses the title, date/time, tags, list, and reminder into a task.
3. Click **TaskFlow** in the sidebar, or open `http://127.0.0.1:13090` directly in a browser.

![Today view: views and lists on the left, tasks in the middle, task details in a side drawer](img/panel-today.webp)

## Using it in chat

You never need to name a tool; the agent picks the right `taskflow_*` tool:

| Say something like | What happens |
|---|---|
| Today what's on my plate? | Today view: overdue, due today, in progress |
| Mark "product review" as done | Completes the task; recurring tasks spawn the next occurrence |
| Add two subtasks to "write the weekly report" | Add / toggle / remove subtasks |
| Create a list called "Reading" | Create, rename, or archive lists |
| Start a 25-minute focus session | Start / finish pomodoro sessions and track minutes |
| Check in on my daily reading habit | Create habits, check in, count streaks |
| Today's briefing | Completed-today count, overview, pending habits, focus minutes |

## Web panel

The sidebar panel and `http://127.0.0.1:13090` are the same interface:

- **Sidebar**: Today / Planned / All / Completed / Trash views plus lists for filtering.
- **Center**: natural-language quick add, tasks grouped by Overdue / Today / Tomorrow; the Today view also shows the focus timer and habit strip.
- **Detail drawer**: click any task to edit title, description, priority, list, due date/time, tags, subtasks, or to complete/delete it.

![Task detail drawer: edit fields, manage subtasks, complete or delete](img/panel-detail.webp)

Quick add understands dates (today / tomorrow / specific dates), times, priorities, `#tags`, `@lists`, recurrence rules, reminders, and estimated pomodoros.

On small screens the layout switches to horizontal view tabs, a drawer sidebar, and a bottom detail sheet:

![Mobile today view](img/panel-mobile.webp)

## Recurrence and reminders

- Recurrence supports **daily / weekly (with weekdays) / monthly / yearly**, with intervals, an until date, and a remaining count.
- Timed tasks raise reminders `reminderLeadMinutes` early through the `taskflow/reminder-due` event.

## Data and privacy

- Everything is stored locally in `~/.dsh/taskflow/tasks.json` (configurable via `dataDir`), written through a serial queue with atomic replace and a `.bak` backup.
- The web panel listens only on `127.0.0.1:13090` and rejects cross-origin requests; the plugin makes no outbound network calls, collects no telemetry, and needs no account.
- To back up or migrate, just copy the JSON file.

## FAQ

**The sidebar has no TaskFlow entry.** Make sure DSH was restarted and TaskFlow is enabled on the Plugins page.

**The sidebar panel is blank.** The plugin starts the panel at `webPanelPort` (default `13090`) automatically. If `webPanel` is disabled in config, run `npm run ui` (or `dsh-taskflow-ui`) manually.

**Change the panel port.** Update `webPanelPort` in the plugin config and the `PANEL_URL` constant in `client.js`, then restart.

**Sync across devices.** TaskFlow is local-only; you may place the data directory in a synced folder, but avoid concurrent writes.
