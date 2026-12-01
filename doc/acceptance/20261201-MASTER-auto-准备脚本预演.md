# MASTER准备脚本草案｜自动预演与参数校验

- 专题/类型：MASTER/auto，辅助环境准备，非产品开发轮次。
- 执行者：本轮AI，工具Python3.13.15/Windows；目标Ubuntu22.04+实际执行仍未验证。
- 时间：首次记录2026-12-01T08:41:08+08:00；最终测试证据时间2026-12-01T08:55:48+08:00，整理2026-12-01T08:59:36+08:00。用户原始发送时间未提供；clock及真实系统时间。
- 基线：dev/2612-s1，HEAD 5c0e3e4b26871f4d613b3c862c588531d5100878，起始工作区与暂存区空；用户已经提交R03，不覆盖其历史，不自动提交本次修改。
- 范围：仅MASTER辅助工具、配置/说明、测试/证据、讨论及日志。AGENTS/项目Readme、业务源码和开发进度不变，R04未开始。
- 关联：[需求/确认与待定记录](../../prompt/routemap/change-requests/20261201-MASTER准备与部署账号分工.md)、[工具说明](../../tool/linux-master-setup/README.md)；QA与每日日志为MASTER-SETUP-20261201。
- 用户人工/外部反馈：未收到；用户对授权原则的确认是需求决定，不是实际验收。

| 项 | 标准/命令 | 实际 | 结果 |
| --- | --- | --- | --- |
| A01 参数和默认权限 | python -B test/tool/master_setup_test.py | 最终16项全过，退出0；非法账号/路径、未定授权拒绝、身份/公钥检查等 | PASS，仅可移植逻辑 |
| A02 路径独立和只预演 | 三个入口从无关临时cwd运行，默认不创建目标目录 | 都输出/home/ohw-master目标；无写入、未调用特权变更 | PASS |
| A03 失败关闭 | Windows --apply、坏公钥在变更前拒绝；未定sudo等非空拒绝 | 负向用例通过；不借测试执行useradd/root操作 | PASS |
| A04 语法 | ast.parse feature_version=(3,10) 对全部新Python文件 | Python3.10语法通过；不等于Ubuntu运行兼容实测 | PASS |
| A05 实际Ubuntu账号 | root运行useradd/UID/GID/HOME/重复执行/冲突与中断恢复 | 当前WSL无发行版，没有Linux执行 | NOT_RUN |
| A06 目录/链接/SSH | directoryFD/O_NOFOLLOW所有权/链接攻击、公钥与密码登录 | 仅实现检查与可移植验证，实际Linux/sshd未运行 | NOT_RUN |
| A07 sudo/Broker | MASTER最终系统安装/更新/子用户管理授权 | 按用户允许留空；不授sudo、不装Broker | NOT_RUN / PENDING_NOT_IMPLEMENTED |
| A08 人工/外部验收 | 用户在目标Ubuntu执行并反馈 | 尚未收到，不能用Windows测试代替 | NOT_RUN |

## 命令、证据与过程

实际运行：python -B test/tool/master_setup_test.py（首次15项通过；随后增加非普通公钥文件拒绝并完善输出，最终16项通过）；python -B tool/linux-master-setup/prepare-master.py --dry-run；通过Python ast.parse核对3.10语法。最终结果和哈希见[checks.json](../../test/evidence/20261201/master-setup/checks.json)、[完整输出](../../test/evidence/20261201/master-setup/python-tests.txt)、[预演](../../test/evidence/20261201/master-setup/preview.json)。

首次wsl --list受沙箱访问限制，按工具权限重试后确认主机未安装Linux发行版；没有安装WSL/虚拟机、部署或SSH访问。收尾曾因沙箱临时快照对宿主不可见而中止归档命令，未发生部分文档写入；用已核对起始洁净HEAD只读恢复三份基线，不还原工作区。没有执行产品构建/测试；R03的55份产品/测试源码哈希作为只读不变检查，不冒充本专题产品回归。没有新增产品工单或推进主验收。

## 结论和下一步

可移植预演与逻辑测试PASS；工具仍为草案，Linux实际执行/SSH/特权委托均待验证。建议先由主机管理员审阅后在隔离Ubuntu创建测试MASTER，并保留原管理员连接；确认目录权限和登录，再补确定的固定授权动作。当前MASTER草案不满足全部最终部署运维/子用户管理需求，不能凭“账号已创建”宣布全权限就绪。

目录与账号分工未冻结；用户明确允许不确定部分留空，本次不擅自填成宽泛sudo授权。未暂存、提交、推送或操作分支；人工PENDING。
