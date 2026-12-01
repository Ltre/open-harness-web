# 本地开发、初始化与双站启动

当前工程交付范围见 [R03](dev-progress/R03.md)。已实现 Web 身份、持久会话、平台消息与任务、开发演示增量及两个独立回显；真实 Codex、文件能力和完整后台按后续计划推进。工程自动验证不代替人工验收或 Linux 安全验收。

## 环境和账号初始化

已验证 Windows 11、Node 24.17.0、npm 12.0.2、Chrome 158.0.8127.37；Node 内置 SQLite 3.53.0。使用项目本地依赖，不修改官方 Codex 或全局 Node/npm。

在当前仓库根目录的普通交互终端运行：

```powershell
npm ci
npm run setup
npm run user:add
npm run dev
```

已有依赖时无需重复 npm ci。setup 只允许首次初始化，交互输入管理员用户名、两次密码和全局客户端名称；user:add 创建普通 **Web 成员**，目前不会创建 Linux 用户。没有注册入口、默认账号或默认密码，正常启动不导入测试身份。

密码至少 12 位，不接受命令行或环境变量传入，输入不回显；需要支持 TTY/raw mode 的普通交互终端。用户名为 3～32 位字母、数字、下划线或短横线，按小写保存。不要把密码写入脚本或日志。

- 成员前台：http://127.0.0.1:5173。
- 管理后台：http://127.0.0.1:5175。
- 两个 Gateway 监听回环地址 4310、4315；开发服务器代理本站 HTTP 和 WebSocket，并保留公开 Host/Origin。
- Ctrl+C 停止本次启动的服务；后端改动需重启，前端支持 HMR。旧版开发进程请在原终端自行停止，不自动关闭其他进程。

两站独立登录，普通成员不能进入后台。当前后台可保存客户端名称、处理修订冲突；原生账号首次登录锁名和双确认解锁仍待 R13。

## R03 消息与双回显操作

npm run dev 默认启用明确标识的 development-demo Adapter，仍使用真实 Web 登录。它只按输入产生确定性分段文本和工具状态样本，不调用 Codex、不执行命令、不读取文件；页面持续显示未连接真实 Codex。

1. 登录成员前台，新建或打开自己的会话，输入消息后点击发送，或按 Ctrl+Enter。
2. 右侧“任务”（手机通过“文件与任务”抽屉）可见排队、运行、完成、中断或取消状态；排队和运行任务可取消。
3. 默认“原生回显”展示平台结构化消息；手动切到“日志回显”读取该会话实际写入的 log.md。当前为演示结构，原生 Thread/turn 等字段为空。
4. 刷新仍保留消息和任务；切换会话会清空旧订阅及旧画面。断线后重新订阅游标，缺口由快照/补传恢复；过期登录会返回登录流程。
5. 生成过程中仍可发送插话，当前按新任务排队，不会 steer 当前回复；日志在接续回复处标明任务归属。取消后保留已生成片段；服务重启把未完成演示任务记为失败，不擅自重新执行。已完成历史继续保留。

输入最多 4000 字符，每会话最多 8 个待执行任务，全局最多 128；演示运行最多 4 个会话并行，同会话串行。这是 R03 开发调度边界，正式配额/持久领取/租约和资源控制仍在 R14 等轮次。

界面显示最近 200 条消息和最多 200 个任务；更早数据保留在数据库，完整分页/虚拟化后续实现。日志以 UTF-8 字节游标分块读取，页面保留最近约 100 万字符；完整文件留在服务端。界面只按文本展示，不执行用户 HTML/SVG。

禁用演示（PowerShell）：

```powershell
$env:OHW_DEMO_ENABLED='0'
npm run dev
```

重新启用设为 '1' 或移除此变量再启动。关闭驱动后消息写入返回 503；不会静默切换到真实 Codex。生产启动检测到 OHW_DEMO_ENABLED=1 会直接失败，包括构建后的 Gateway 入口。

## 本地数据及迁移

默认数据库为 .local/platform.sqlite，SQLite WAL + FULL 同步；保存密码 scrypt 哈希、登录会话、Web 会话、设置及平台消息/任务/事件，不存原生 Codex 凭据。Cookie 随机令牌仅存哈希，CSRF 绑定本站登录，浏览器 localStorage 不保存令牌。

R03 将数据库 user_version 从 1 事务迁移到 2，增加 conversation_tasks/messages/events，保留 R02 身份、设置、登录和会话；未知更高版本拒绝启动。首次升级前，先停止服务并备份平台数据，不在运行中的 WAL 数据上随意复制单个主库。

独立演示数据位于数据库同级 session-data/{webSessionId}/：

```text
log.md
events/000001.jsonl
```

这些是平台开发数据，尚未初始化 Linux 成员 HOME、正式 sessionN 或原生 Thread。事件先事务落 SQLite，独立 JSONL/log.md 同步后才发送实时通知；日志接口等待文件同步并读取真实文件。启动按持久事件重建演示日志；手工改动日志不属于受支持的编辑流程。日志轮转、高水位及完整崩溃注入在后续轮次完善。

默认 .local 和测试 test/.runtime 均被忽略，勿把含身份/聊天数据的数据库提交到 Git。更换 OHW_DB_PATH 到其他目录时，部署者负责权限、备份和忽略配置。

## 配置与构建

```powershell
npm run build
npm start
```

build 包含全部类型检查，输出 dist/node、dist/web、dist/admin 及 source map。start 以 production 模式启动回环地址双 Gateway，演示驱动必须关闭。生产 Cookie 始终 Secure，正式登录需要 HTTPS 反向代理。

| 变量 | 默认 / 含义 |
| --- | --- |
| OHW_DB_PATH | .local/platform.sqlite，双 Gateway 共用平台数据库 |
| OHW_PORT / OHW_ADMIN_PORT | 4310 / 4315 |
| OHW_WEB_PORT / OHW_ADMIN_WEB_PORT | 5173 / 5175，开发前端端口 |
| OHW_MEMBER_ORIGIN / OHW_ADMIN_ORIGIN | 开发时对应前端地址；生产为两个不同 HTTPS 域名 |
| OHW_DEMO_ENABLED | 开发启动器默认 1；直接启动 Gateway 默认关闭；生产禁止 1 |

例如生产地址可分别为 https://app.example.com 与 https://admin.example.com。代理须保留公开 Host/Origin，支持 WebSocket Upgrade，不把后台路径转到成员服务。本站接口逐次验证身份、属主、写请求 Origin/CSRF；Cookie 不共享父域。生产 DNS/TLS 及 Linux 部署仍未执行，不把 localhost 两端口测试当正式双域名验收。

## 验证和接续

```powershell
npm run typecheck
npm run build
npm run test:api
$env:OHW_BROWSER_CHANNEL='chrome'
npm run test:e2e
```

浏览器使用隔离数据：开发成员/后台 5174/5176、Gateway 4312/4314，构建版 HTTP test 模式 4311/4313；不复用用户服务。测试仅使用明确 fixture，网络 trace 关闭。证据与详细结果见 [R03 验收](acceptance/20261201-R03-auto-消息任务与独立双回显.md)及 [测试入口](../test/README.md)。

下一轮按授权执行 R04 基础网盘，复用身份、会话及工作台；真实 Codex 在 R05 前置检查通过后的 R06 接入。[原生兼容基线](../docs/compat/codex/baseline.json)仍为 PENDING_VERIFICATION。
