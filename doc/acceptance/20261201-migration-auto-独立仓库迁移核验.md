# 独立仓库迁移｜自动核验

- 来源auto；执行者AI/Python3.13/Git2.54.0.windows.1，非人工产品验收。
- 记录时间：2026-12-01T02:40:03+08:00（宿主实时时钟转Asia/Singapore）；首次记录02:25:17 +08:00来自clock UTC，用户原始时间未知。
- 源：E:\Workspaces\github\Ltre\Ltre.tool\open-harness-web；目标：E:\Workspaces\github\Ltre\open-harness-web。
- 起止含首尾：15e482512e73c10a0ae1f7bf56060a7033630f55 → 18e19c90ded6d77e6ea755aabe084cb828ac7fb6；目标main：038d8c2d6a3b429d07d87c35d19e12c45d866412。

本次为用户明确授权的独立仓库迁移／非开发轮次。源分支dev/2611-s1-Q1、起始及截止HEAD均18e19c90ded6d77e6ea755aabe084cb828ac7fb6，源暂存区为空，原工作区prompt/prompt-261120.md为+2/-2。目标原为仅有.git的空仓库、尚无提交的main，origin已核对。按确认方案1～5使用Git原生fast-import导入重建历史，read-tree HEAD只初始化历史基线索引，没有暂存当前工作区差异；源Git未写入。

按codex-webshell/及open-harness-web/选取25条项目提交，剔除无关项目和无项目改动的合并，第一条为新根。旧codex-webshell目录保留，后期项目提升至根；每个快照使用原blob和文件mode重建，作者/提交者身份、时间、编码及提交说明逐字节保留。复制全部8960文件、1841目录（193185847字节），包括忽略文件和空目录；SHA-256及集合与源快照相等。目标现有main为038d8c2d6a3b429d07d87c35d19e12c45d866412，对应原截止点；目标.git/config及HEAD符号引用保留。

| 核验 | 实际结果 | 状态 |
| --- | --- | --- |
| 完整文件与空目录 | 8960文件、1841目录、193185847字节，哈希及集合一致 | PASS |
| 历史与目录 | 25条，旧目录保留、后期提升至根 | PASS |
| 元数据、对象及边界 | 逐条一致，单根，fsck通过 | PASS |
| 源/目标Git保护 | 源原文件及Git不变，目标配置不变 | PASS |
| 私有数据与暂存 | 保持忽略，当前差异未暂存 | PASS |
| 原有未提交差异 | 提示词+2/-2及3份文档换行差异原样保留 | PASS |
| 产品回归/人工确认 | 本次不执行，待用户确认迁移结果 | NOT_RUN |

先在临时裸仓库校验，再导入目标；25次ls-tree/cat-file逐项比较树、blob、mode及元数据，全部PASS；rev-list --count HEAD=25，单一根与首提交映射相符，首三次提交仍含codex-webshell，末次126个跟踪文件位于根；fsck --full退出0。复制前后8960文件哈希及1841目录集合一致；diff --cached为空；check-ignore确认.local、node_modules、dist、test/.runtime忽略且未跟踪。三份原文档统一换行后与HEAD相等，磁盘原字节保留；diff --ignore-space-at-eol只剩提示词内容变化。产品功能回归、构建、Linux/原生及人工验收均NOT_RUN，本次只验证迁移完整性。

首次准备使用执行沙盒临时目录，进程结束后目录被回收，随后导入命令找不到脚本，此时目标未写入。改为同一受权宿主进程重新生成、校验、复制和导入，成功。收尾编排首次语法错误未执行，修正后执行。宿主临时工作目录为C:\Users\FF\AppData\Local\Temp\open-harness-web-migration-20261201-e37c3fly；未重复导入或向源提交。

## 证据及后续

- [SHA对照](../../test/evidence/20261201/repository-migration/commit-map.json)、[检查结果](../../test/evidence/20261201/repository-migration/checks.json)。
- [126份跟踪文件复制清单](../../test/evidence/20261201/repository-migration/tracked-file-copy-manifest.json)。
- 全8960份逐文件复制行数与哈希仅存.local/repository-migration/20261201/all-copied-files.json，Git忽略；报告不披露认证信息。
- [变更决定](../../prompt/routemap/change-requests/20261201-独立仓库与历史迁移.md)、[日志](../dev-log/dev-20261201.md)、[QA](../../prompt/QA-log/QA-20261201.clog)。
- 记录是复制完成后的新增/追加；原日志及QA字节前缀保持。产品进度不增轮，当前差异不补提交。
- 不推送、不删旧项目、不清理文档前缀；旧路径和旧SHA正文保留，用户确认后再授权下一步。
