# 任务流 · dsh-taskflow

**任务流（TaskFlow）** 是面向 [DeepSeek Harness (DSH)](https://github.com/demonsan/deepseek-harness) 的任务管理插件 bundle：插件列表、侧栏入口、面板与文档统一使用 **任务流 / TaskFlow** 这一名称。提供主动捕捉式自然语言收集（无需明确说“添加到待办”）、今日视图、日历排期、清单与标签、子任务、重复任务、番茄专注与习惯打卡等能力。

> **免责声明**：本项目为个人学习与实验性质的独立作品，仅实现待办清单类软件的通用功能，与任何商业待办产品及 DeepSeek 官方均**无任何关联、授权或背书**，也不提供与第三方服务的账号同步或数据互通。

📖 **图文使用手册**：[docs/DETAIL.zh.md](./docs/DETAIL.zh.md)（English: [docs/DETAIL.md](./docs/DETAIL.md)），同时会显示在 DSH「插件」页的任务流详情中。

## 特性

- **主动捕捉**：向系统提示词贡献引导段（`promptGuidance`，默认开启），用户顺口提到“明天要交周报”“周五前记得续费”“提醒我”时 Agent 会直接记录，无需明确指令；同时强化了所有 `taskflow_*` 工具的触发描述
- **自然语言快速添加**：解析「明天下午3点 高优先级 交周报 #工作 @工作 提醒我 2个番茄」
- **完整任务模型**：优先级 0–3、到期日/时间、提醒、标签、清单、子任务、番茄数、回收站
- **重复规则**：每天 / 每周指定星期 / 每月 / 每年，支持间隔、截止日期与剩余次数；完成后自动生成下一实例
- **视图与回顾**：今日、计划、全部、已完成、日历月历视角（月网格排期 + 当日日程 + 当日添加）、日历区间、每日简报
- **专注与习惯**：专注条支持关联任务、15/25/45/60 分钟时长、倒计时、完成/放弃与今日统计；任务详情可一键开始专注；习惯支持面板内创建与打卡
- **本地可靠存储**：串行写入队列 + 临时文件原子 rename + `.bak` 备份回退；日期使用 `YYYY-MM-DD` 字符串避免时区漂移
- **Cordis 集成**：以 `ctx.taskflow` 暴露服务，通过 `taskflow/*` 进程内事件与其他插件协作；提醒定时器与工具注册随插件 fiber 卸载自动撤销

**隐私说明**：所有数据仅保存在本机 JSON 文件中（默认 `$DSH_HOME/taskflow` 或 `~/.dsh/taskflow`），插件不发起网络请求、不收集遥测、不需要账号或 API Key。

## 安装

需要 Node.js `^22.19.0 || >=24.0.0` 与 DSH 运行环境；兼容 DSH 0.3 与 0.4 宿主（0.4.2 起适配 0.4 的 settings 服务与工具类型契约）。版本变更见 [CHANGELOG.md](./CHANGELOG.md)。

```bash
# 从 npm 安装（推荐）
dsh plugin --profile desktop add @layhwang/dsh-taskflow   # DSH Desktop
dsh plugin --profile web add @layhwang/dsh-taskflow       # DSH Web

# 或从源码 checkout 安装（本仓库已附带 lib/ 构建产物）
npm run build
dsh plugin --profile desktop add link:<本仓库绝对路径>
```

安装后重启 DSH，入口有三处：

1. **侧栏「任务流」页**：客户端半区注册了 `sidebar.panellist` 与 `main` 面板。插件会向 DSH 宿主 Web 服务注册同源路由 `/__taskflow/`（`auth: required`，仅已登录 / 已配对的浏览器会话可访问），面板从当前页面同源加载，因此**本机、DSH Web 以及经域名 / 远程访问的手机浏览器都能正常打开**；桌面端（Electron 自定义协议）若同源路由不可用，会自动回退到本机 `127.0.0.1:13090`。
2. **对话工具**：直接说「今天有什么待办」「明天下午3点交周报」，Agent 调用 `taskflow_*` 工具。
3. **「插件」页**：显示任务流图标、名称与介绍，可查看 / 启停 `@layhwang/dsh-taskflow`，详情页内嵌图文使用手册。

`webPanel`（默认 `true`）只控制是否额外启动本机 `127.0.0.1:13090` 独立面板服务（桌面端回退与独立访问用），`webPanelPort` 可改端口；同源路由不依赖该端口，远程 / 域名访问不受影响。

## 本地 Web 面板

除侧栏同源面板外，插件还附带一个可独立运行的浏览器面板（与 DSH 插件**共享同一份 `tasks.json`**：在网页里勾选/新增的任务，Agent 对话里立即可见，反之亦然）。

```bash
npm run ui
# 打开 http://127.0.0.1:13090
```

支持选项：`--port <端口>`（默认 13090）、`--host <地址>`（默认仅 127.0.0.1）、`--data-dir <目录>`。也可安装后直接运行 `dsh-taskflow-ui`。

界面包含：今日 / 日历 / 计划 / 全部 / 已完成 / 回收站视图、清单筛选与新建、自然语言快速添加、任务详情编辑与子任务管理、优先级/日期/标签、专注倒计时（可关联任务、选时长、完成/放弃）与习惯打卡/新建。服务仅监听本机回环地址，不对外暴露。

## 配置

通过 `cordis.patch.yml` 或 DSH 设置卡片配置（Schemastery schema 见 `src/config.ts`）：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `dataDir` | `$DSH_HOME/taskflow` 或 `~/.dsh/taskflow` | 本地数据目录 |
| `timezone` | `Asia/Shanghai` | 用于「今天/明天」与提醒判定的 IANA 时区 |
| `defaultProjectId` | `inbox` | 默认清单 |
| `reminderLeadMinutes` | `15` | 自然语言含「提醒我」时的默认提前分钟数 |
| `pomodoroMinutes` | `25` | 默认番茄钟时长 |
| `autoBriefing` | `false` | 会话创建时广播今日简报事件 |
| `promptGuidance` | `true` | 向系统提示词注入主动捕捉引导，让 Agent 无需明确指令即可记录待办 |
| `maxListResults` | `50` | 查询工具默认返回上限 |
| `enableReminderTimer` | `true` | 是否启用到期提醒定时器 |
| `webPanel` | `true` | 随插件自动启动本机独立 Web 面板（侧栏同源路由始终启用，不依赖此项） |
| `webPanelPort` | `13090` | 本机独立 Web 面板端口（桌面端回退地址） |

## 工具清单

| 工具 | 用途 |
|---|---|
| `taskflow_quick_add` | 中文自然语言快速收集 |
| `taskflow_task_create` / `update` / `complete` / `delete` / `query` | 任务增删改查与筛选 |
| `taskflow_today` | 今日视图（逾期 / 今天 / 计划） |
| `taskflow_calendar` | 日历区间视图 |
| `taskflow_project_manage` | 清单管理 |
| `taskflow_subtask_manage` | 子任务管理 |
| `taskflow_focus` | 番茄专注会话 |
| `taskflow_habit` | 习惯与打卡 |
| `taskflow_briefing` | 每日回顾简报 |

事件：`taskflow/task-created`、`taskflow/task-updated`、`taskflow/task-completed`、`taskflow/project-created`、`taskflow/reminder-due`、`taskflow/focus-started`、`taskflow/focus-finished`、`taskflow/habit-checkin`、`taskflow/briefing-ready`。

## 开发

```bash
npm run typecheck   # TypeScript 类型检查
npm run build       # 编译到 lib/
npm test            # 构建后运行核心逻辑与工具契约测试
```

## 许可

[MIT](./LICENSE) © 2026 Lay0407
