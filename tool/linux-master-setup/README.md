# Linux MASTER 准备工具（草案）

用于即将开展的 Ubuntu 测试环境准备，属于辅助工具，不推进产品开发轮次。当前只落实普通 MASTER 的账号、私有目录和可选 SSH 公钥；**系统安装/更新、MANAGER/WEB/customerN 创建等特权委托仍待明确，配置留空，脚本不会授予 sudo 或安装 Broker。**

## 文件和运行要求

- `prepare-master.py`：统一入口，先创建账号，再配置目录/可选公钥。
- `create-master-user.py`：只创建 Linux 账号并记录身份；HOME 及项目目录由下一步初始化。
- `configure-master-permissions.py`：核对已由本工具创建的身份，配置私有目录及可选公钥。
- `master_setup.py`：共享实现；`master-config.example.json`：无秘密的配置样例。
- Python 3.10+ 标准库；实际执行目标为 Ubuntu 22.04+，由已有 root 或可 sudo 的主机管理员执行。没有 Python 时，由该管理员通过主机正常的软件管理流程安装。
- 默认配置按脚本自身位置查找；目标 Linux 目录按账号生成，与终端 cwd 无关。显式 `--config` 请使用绝对路径。
- Windows 可预演及运行参数测试，不能创建 Linux 账号。没有在本机安装 Linux/虚拟机或访问 VPS。

## 推荐流程

把整个 `tool/linux-master-setup/` 目录上传到目标 Ubuntu 的运维暂存区，先阅读文件，再使用绝对脚本路径。下面 `/root/ohw-master-setup` 为上传位置示例，按现场替换。

1. 复制配置到主机管理员控制的位置，例如 `/root/ohw-master.json`；不要把真实配置、IP、密码、私钥放进仓库。
2. 账号名默认 `ohw-master`；需要其他名称时先修改配置。这个账号必须是新的独立账号，本工具拒绝自动接管已存在的用户或同名组。
3. 先预演（不需 root），确认目录和待定权限：

```bash
python3 /root/ohw-master-setup/prepare-master.py --config /root/ohw-master.json --dry-run
```

不传 `--apply` 也只预演。明确执行：

```bash
sudo python3 /root/ohw-master-setup/prepare-master.py --config /root/ohw-master.json --apply
```

已登录 root 时可去掉 sudo。也可分别运行 create-master-user.py 和 configure-master-permissions.py，参数相同。**这些源脚本是由主机管理员审阅后手动执行的准备工具，不是可直接加入 NOPASSWD 的长期提权入口。**

## MASTER 的当前目录和权限

| 路径 | 所有者 | 权限/用途 |
| --- | --- | --- |
| `/home/ohw-master/` | MASTER:MASTER 私有组 | 0700，账号 HOME |
| `/home/ohw-master/open-harness-web/` | MASTER:MASTER | 0700，项目检出/用户范围内测试工作目录 |
| `/home/ohw-master/open-harness-web/.local/` | MASTER:MASTER | 0700，项目私有配置/运行数据；Git 已忽略 |
| `/home/ohw-master/deployment-packages/` | MASTER:MASTER | 0700，准备发布包 |
| `/home/ohw-master/toolchains/` | MASTER:MASTER | 0700，用户范围内工具链；不改全局 Node/Codex |
| `/home/ohw-master/.ssh/` | MASTER:MASTER | 提供公钥时建立，0700 |
| `/home/ohw-master/.ssh/authorized_keys` | MASTER:MASTER | 提供公钥时建立，0600 |
| `/var/lib/OpenHarnessWeb/master-bootstrap/` | root:root | 0700，准备锁及身份记录；MASTER 无直接访问权 |

masterUser 改名时，HOME 按新名字生成。账号使用 /bin/bash，仅加入自己的私有主组，不加入 root/sudo/docker 等组。没有授予读取其他用户 HOME、修改 /etc、写最终系统安装目录、操作任意 systemd 单元或创建 Linux 用户的权限。系统公共运行库的正常读取仍按主机既有权限。

最终 `/usr/local/OpenHarnessWeb/`、服务配置/数据目录、受限 sudo/Broker 入口及各级账号名称尚未定版，当前不创建、不分配权限。现有产品两站共用 SQLite，分成两个 Linux 服务账号后，共库目录权限或拆库边界须单独确定。

## 登录凭据

创建时密码被锁定，不生成、不记录或输出密码。

- 推荐公钥：把**公钥**放在主机管理员能读取的绝对路径，把该路径写入 sshPublicKeyFile，再运行统一入口。不要提供私钥。只接受单条无选项的常见 OpenSSH 公钥；不接受 command= 等 authorized_keys 选项。
- 使用密码：sshPublicKeyFile 留空，由主机管理员在交互终端另行执行：

```bash
sudo passwd ohw-master
```

账号有密码不等于 sshd 已允许密码登录。实际能否 SSH 登录取决于 VPS 现有 SSH 配置；此工具不改 sshd、端口、防火墙或认证策略。公钥/密码均未配置时，账号尚不能交付登录使用。

在保持原管理员连接的情况下，另开终端验证 MASTER 登录，再交付账号用于后续测试。不要提前关闭唯一管理员连接。

## 留空的配置与后续工作

| 字段 | 当前值 | 处理 |
| --- | --- | --- |
| managerUser / webUser | 空字符串 | 账号划分方案待确认，不创建 |
| privilegedHelper | 空字符串 | 受限管理程序/服务待实现 |
| sudoActions | 空数组 | 不写 sudoers，不授予系统权限 |

这几个字段在当前草案中填入内容会拒绝执行，避免被误解为已配置授权。等固定动作、root 持有的入口、调用者限制和 Linux 测试完成后再实现；不要自行填 ALL、bash、useradd 或通配 systemctl。

用户已确认“MASTER 需要获准执行受控的系统安装操作”；**本草案尚未兑现该提权委托**。因此现在可先准备普通登录和项目私有目录，系统级安装/跨 UID 操作仍由主机管理员协助。后续必须补齐这部分才能把所有部署/子用户管理工作交给 MASTER。

## 重复执行、失败与验证

只认可本工具 root 持有的身份记录和匹配 UID/GID/HOME；不接管宿主已有用户，不自动删除/回滚账号。重新执行不重置密码、不覆写不同公钥、不递归 chown/chmod 项目文件；只配置列出的目录。目录通过 Linux directory FD + O_NOFOLLOW 访问，拒绝链接和外来所有者；此辅助工具不等于产品 Worker/沙盒强隔离证明。

部分失败后账号可能已创建或目录部分就绪；保留现场由主机管理员检查。不要删除身份记录强行接管。工具也不撤销主机已有的全局 sudo/LDAP 等授权策略；最终由管理员检查 `id ohw-master`、`sudo -l -U ohw-master`、目录权限和实际登录。

本次 Windows 仅运行标准库测试和跨 cwd 预演；Linux useradd、文件所有权/链接负向及实际 SSH 未运行，见专题自动验收记录。测试入口：

```powershell
python -B test/tool/master_setup_test.py
python -B tool/linux-master-setup/prepare-master.py --dry-run
```

依据：[useradd](https://man7.org/linux/man-pages/man8/useradd.8.html)、[sudoers](https://man7.org/linux/man-pages/man5/sudoers.5.html)、[Python目录FD接口](https://docs.python.org/3.10/library/os.html)。目录和授权尚在讨论，别把此草案当最终部署安装器。
