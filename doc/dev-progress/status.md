# OpenHarnessWeb 开发进度总表

> 初始化日期：2026-11-30（Asia/Singapore）。最近产品轮次：R03已完成工程自动验证，人工待验收。

## 当前状态

- 产品开发：R01～R03工程已完成；R03为消息、任务和独立双回显开发演示，人工待验收。
- 计划：[50 轮 / 75 小时总计划](../../prompt/routemap/OpenHarnessWeb-多轮开发总计划-v1.0.md)。
- 实现完成度：**3/50 轮（6%）**；NOT_STARTED=47，IN_PROGRESS=0，DONE=3，PARTIAL=0，BLOCKED_ENV=0，BLOCKED_TECH=0。此百分比仅按轮次计数。
- 首版验收：**0/42 项通过**；NOT_RUN=42，PASS=0，FAIL=0，BLOCKED=0；见[实际验收状态](acceptance.md)；[计划矩阵](../../prompt/routemap/OpenHarnessWeb-需求覆盖与验收矩阵-v1.0.md)仅作定义。
- Codex 兼容基线：PENDING_VERIFICATION；已建立占位档案、尚未实测正式基线，不把当前编写规范当成安全 POC。
- 最近工程验证：2026-12-01T08:18:03+08:00；实际分支 `dev/2612-s1`，起始/当前HEAD `993c828cd4ac33322a31a6da5b6b960af3eb5be8`，本轮修改尚未提交。用户未指定其他分支且无异常，沿用当前分支。
- R02恢复执行基线（历史快照）：分支 `dev/2611-s1-Q1`，起始HEAD `c8cb4c2e26468b006447cdc46693f4449f5a8951`；详见[R02标记](R02.md)及[迁移SHA映射](../../test/evidence/20261201/repository-migration/commit-map.json)，不能当成当前仓库分支或当前工作区状态。
- 产品交付边界：R03平台消息/任务/双回显已可演示；真实Codex、文件、Linux用户管理和完整后台仍按后续轮次，不能把演示当原生调用。
- 当前待办：用户按[启动说明](../development.md)人工验收R03；R04未开始。R03工程无剩余阻塞，原生/生产门槛仍未执行。

## 最近记录

- R03最终完整构建、23项API/协议和14项Chrome通过；[详细验收](../acceptance/20261201-R03-auto-消息任务与独立双回显.md)、[证据](../../test/evidence/20261201/R03/checks.json)、[R03标记](R03.md)。人工待验收。
- 首次20/13通过、过期夹具中止、异步文件比较失败及22/14阶段复验均保留；最新插话归属修复以23/14证据为准。
- [当日日志](../dev-log/dev-20261201.md)、[当日QA](../../prompt/QA-log/QA-20261201.clog)；包含Linux权限讨论与插话行为澄清，未修改既定架构。
- R02历史[全量复验](../acceptance/20261130-R02-auto-恢复开发全量复验.md)保留；早先44源码哈希核对仅属于当时快照，不代表R03没有代码变化。
- [进度目录说明](ReadMe.md)；R01～R03标记已建立，未开始轮次不预建空标记。

## 50 轮完成标记

下表依据当前上下篇任务卡，R01～R03工程已完成，其余轮次尚未开始；没有测试结果或交付物证据的轮次不能记 DONE/PASS。日期统一为初始化日，后续以对应 Rxx.md 的真实更新时间与证据为准。

| 轮次 | 计划主要目标 | 实现状态 | 验收状态 | 轮次标记 / 证据 |
| --- | --- | --- | --- | --- |
| R01 | 第一轮就能启动的完整工作台框架 | DONE | PASS | [R01](R01.md) / 2026-11-30；[验证证据](../../test/evidence/20261130/R01/checks.json) |
| R02 | 真实 Web 登录与可保存的会话 | DONE | PASS | [R02](R02.md) / 2026-11-30T21:46:10+08:00；[验收明细](../acceptance/20261130-R02-auto-恢复开发全量复验.md) |
| R03 | 同一工作台跑通消息、任务和两个回显视图 | DONE | PASS | [R03](R03.md) / 2026-12-01T08:18:03+08:00；[自动验收](../acceptance/20261201-R03-auto-消息任务与独立双回显.md)，人工待验收 |
| R04 | 基础网盘真实落盘并接入主体界面 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R05 | Linux 预检、候选版本与最小调用边界 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R06 | 在工作台内完成真实 Codex 文本对话闭环 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R07 | 同 UID 会话、Worker 与宿主工具的访问隔离 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R08 | 安全编辑可信工具与间接执行攻击 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R09 | FD 级安全路径与 Broker/Worker 隔离原型 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R10 | 受控执行与双 UID/双会话门槛裁定 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R11 | 统一授权与最小特权 Broker 正式接口 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R12 | 每 UID Supervisor 与每会话 Worker 生命周期 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R13 | 初始化、客户端名锁定与后台原生认证服务 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R14 | 资源配额和持久任务调度 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R15 | 数字会话目录、真实 Thread 与历史恢复 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R16 | 完整会话管理与可恢复删除 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R17 | 模型、强度、双模式策略和条件回退能力 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R18 | 正式 turn、队列控制、追加与中断 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R19 | 审批归属、权限天花板与唯一决定 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R20 | 事件可靠追加、高水位与崩溃恢复 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R21 | 原生投影、Markdown 日志与独立日志 API | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R22 | 授权实时补传、背压和原生状态对账 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R23 | 多用户 API 端到端回归与早期功能归并 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R24 | 统一主题、登录设置与响应布局补强 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R25 | 完整会话导航与模型/消息输入 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R26 | 原生消息、工具输出、计划与 Diff | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R27 | 可见队列与审批多标签体验完善 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R28 | 独立双回显的轮转、查找与恢复体验 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R29 | 长会话虚拟化与可测性能预算 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R30 | 已有多用户工作台综合联调里程碑 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R31 | fileId 与可靠流式上传 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R32 | workspace 文件操作与编辑冲突 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R33 | 批次上传界面与消息附件 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R34 | 下载、目录打包与 shared 交付 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R35 | 安全 ZIP 检查与 FD 级解压 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R36 | 完整网盘界面与交付物分区 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R37 | 基础预览与高风险内容策略 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R38 | 受限 Office 预览与 Word 两种格式 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R39 | 演示与表格格式补齐 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R40 | 规则技能仓库与会话生效 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R41 | 管理员指导与技能跨会话门槛 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R42 | 后台身份、认证、策略与配额界面 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R43 | 全员聊天、风险审计与任务干预 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R44 | 基线采集、漂移和兼容 runner | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R45 | 候选版隔离与原生数据兼容回归 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R46 | 最终安装包、真实预检与备份恢复 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R47 | 版本切换、回滚与卸载门槛 G3 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R48 | 验收 17.1～17.4 与持续观测启动 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R49 | 满 24 小时分析、故障回归与手册 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |
| R50 | 零破坏验收与全矩阵发布裁定 G4 | NOT_STARTED | NOT_RUN | 未建立 / 未执行 |

## 更新要求

开始、部分完成、阻塞、恢复、结束都同步本表和相应 Rxx.md；实际执行的命令、可公开决策摘要、文件增删与证据写入当日详细日志，问答原文/可见分析/正式回答写入当日 .clog。每轮结束生成可复制 Git title/description，不自动暂存、提交、推送或操作分支。

R01 验证针对可运行框架，不等同于首版功能或Linux安全验收；42项主验收保留未执行状态。
