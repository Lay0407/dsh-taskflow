# dsh-ticktick

面向 [DeepSeek Harness (DSH)](https://github.com/demonsan/deepseek-harness) 的待办任务管理插件 bundle，功能设计参考滴答清单的常见体验：自然语言快速收集、今日视图、清单与标签、子任务、日历排期、重复任务、番茄专注与习惯打卡。

> **免责声明**：本项目为个人学习与实验性质的独立作品，仅模仿待办类产品的通用功能与交互风格；与「滴答清单 / TickTick」及「DeepSeek」官方均**无任何关联、授权或背书**，不提供与上述产品的账号同步或数据互通。如需使用官方产品，请访问其官方网站。

## 特性

- **自然语言快速添加**：解析「明天下午3点 高优先级 交周报 #工作 @工作 提醒我 2个番茄」
- **完整任务模型**：优先级 0–3、到期日/时间、提醒、标签、清单、子任务、番茄数、回收站
- **重复规则**：每天 / 每周指定星期 / 每月 / 每年，支持间隔、截止日期与剩余次数；完成后自动生成下一实例
- **视图与回顾**：今日、计划、全部、已完成、日历区间、每日简报
- **专注与习惯**：番茄钟会话、习惯打卡与连续统计
- **本地可靠存储**：串行写入队列 + 临时文件原子 rename + `.bak` 备份回退；日期使用 `YYYY-MM-DD` 字符串避免时区漂移
- **Cordis 集成**：以 `ctx.ticktick` 暴露服务，通过 `ticktick/*` 进程内事件与其他插件协作；提醒定时器与工具注册随插件 fiber 卸载自动撤销

**隐私说明**：所有数据仅保存在本机 JSON 文件中（默认 `$DSH_HOME/ticktick` 或 `~/.dsh/ticktick`），插件不发起网络请求、不收集遥测、不需要账号或 API Key。

## 安装

需要 Node.js `^22.19.0 || >=24.0.0` 与 DSH 运行环境。

```bash
# 构建（本仓库已附带 lib/ 构建产物，可直接安装）
npm run build

# 以 link 方式挂载到 DSH 并重启
dsh plugin --profile web add link:<本仓库绝对路径>
dsh web --dump-config   # 确认 dsh-ticktick 出现在组合树中
```

## 配置

通过 `cordis.patch.yml` 或 DSH 设置卡片配置（Schemastery schema 见 `src/config.ts`）：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `dataDir` | `$DSH_HOME/ticktick` 或 `~/.dsh/ticktick` | 本地数据目录 |
| `timezone` | `Asia/Shanghai` | 用于「今天/明天」与提醒判定的 IANA 时区 |
| `defaultProjectId` | `inbox` | 默认清单 |
| `reminderLeadMinutes` | `15` | 自然语言含「提醒我」时的默认提前分钟数 |
| `pomodoroMinutes` | `25` | 默认番茄钟时长 |
| `autoBriefing` | `false` | 会话创建时广播今日简报事件 |
| `maxListResults` | `50` | 查询工具默认返回上限 |
| `enableReminderTimer` | `true` | 是否启用到期提醒定时器 |

## 工具清单

| 工具 | 用途 |
|---|---|
| `ticktick_quick_add` | 中文自然语言快速收集 |
| `ticktick_task_create` / `update` / `complete` / `delete` / `query` | 任务增删改查与筛选 |
| `ticktick_today` | 今日视图（逾期 / 今天 / 计划） |
| `ticktick_calendar` | 日历区间视图 |
| `ticktick_project_manage` | 清单管理 |
| `ticktick_subtask_manage` | 子任务管理 |
| `ticktick_focus` | 番茄专注会话 |
| `ticktick_habit` | 习惯与打卡 |
| `ticktick_briefing` | 每日回顾简报 |

事件：`ticktick/task-created`、`ticktick/task-updated`、`ticktick/task-completed`、`ticktick/project-created`、`ticktick/reminder-due`、`ticktick/focus-started`、`ticktick/focus-finished`、`ticktick/habit-checkin`、`ticktick/briefing-ready`。

## 开发

```bash
npm run typecheck   # TypeScript 类型检查
npm run build       # 编译到 lib/
npm test            # 构建后运行核心逻辑与工具契约测试
```

## 许可

[MIT](./LICENSE) © 2026 Lay0407
