# 测试入口

在当前仓库根目录运行；用例、helper、fixture、配置和独立证据放 test/，编译产物只放 dist/。当前套件覆盖 R03 与有效的 R01/R02 回归，不代表真实 Codex 或 Linux 安全验证。

- npm run build：Gateway/契约、两个 Vue 应用和测试类型检查，输出 dist/node、dist/web、dist/admin。
- npm run test:api：23 项 Node/tsx 用例，保留 R02 身份/双站/CSRF/登录生命周期/SQLite/静态路径回归，新增消息幂等、属主、队列/取消、事件顺序、独立日志文件、插话/回复接续归属、UTF-8 分页、重启/真实 schema-1 迁移、WebSocket 来源/认证/游标/跨会话/退出/过期/停用，以及生产编译入口拒绝演示。依赖先构建。
- npm run test:e2e：14 项 Playwright 场景，真实 Chrome/Chromium 验证登录、会话保存/刷新、双站后台、主题/手机、文件服务边界，以及演示发送/增量/历史、队列取消、两回显、断线恢复、日志游标失效和移动端消息/任务。
- 默认 Playwright Chromium；已有 Chrome 时设置 OHW_BROWSER_CHANNEL=chrome。本次使用已安装 Chrome，没有安装浏览器。
- test/helpers/e2e-server.ts 在 test/.runtime/R03/ 创建随机隔离数据库并加载测试身份，正常产品启动没有默认身份。构建版用 mode:test + 明确 demoEnabled，不能冒充生产 TLS/演示开放。
- 开发服务使用 5174/5176、4312/4314，构建 HTTP 测试 4311/4313；不复用或停止用户进程。
- 浏览器网络 trace 关闭，避免归档认证 Cookie/CSRF。失败诊断只保存公开源码加载路径，不归档业务 API 请求头/正文。
- 测试密码仅属于隔离 fixture，不在普通日志或 QA 复写。大日志、迁移、断线和权限拒绝均使用自有测试数据。

当前证据在 evidence/{YYYYMMDD}/R03/，日期为 Asia/Singapore；历史 R01/R02 证据保留。artifacts/ 与 .runtime/ 为忽略的临时结果；JSON、脱敏命令输出及截图可归档。失败尝试与复验均保留，不能只报告最后一次通过。

没有官方 Codex 调用、家庭成员原生认证访问、Linux UID/Namespace/Worker 隔离或生产域名/TLS 实测。手机视口不代表真机性能，最新 200 消息窗口不代表万条长会话性能。详细环境、逐次命令和结果见每日开发日志及 doc/acceptance/。
