<p align="center">
  <img src="web/public/icon.svg" width="84" height="84" alt="">
</p>
<h1 align="center">GotchAgent</h1>
<p align="center">
  让浏览器、安卓手机和 Linux 终端接着聊同一个 Codex 对话。
</p>
<p align="center">
  <a href="https://www.npmjs.com/package/gotchagent">npm</a> ·
  <a href="https://github.com/wenlong1019/GotchAgent/releases/latest">下载安卓版</a> ·
  <a href="config/">配置示例</a> ·
  <a href="LICENSE">AGPL-3.0</a>
</p>

每个 Agent 绑定一台机器、一个工作目录、一份 Codex 账号配置和一个固定的 tmux 会话。你可以在电脑上开始任务，在手机上查看进度、回答问题和审批操作，再用 SSH 回到同一条对话。代码和会话历史留在你管理的机器上。

## 快速开始

服务端支持 Linux x64 和 arm64。请准备 Node.js 22.16 或更高版本、npm、tmux、ps 和官方 Codex CLI 0.154.0 或更高版本。安装包已包含 Web、Hub、Runner 和运行时。

```bash
npm install -g gotchagent
cd ~/projects/my-project
gotchagent init
gotchagent login
gotchagent start
gotchagent token
```

1. 在 [本机工作区](http://127.0.0.1:3006) 输入最后一条命令显示的 Hub 令牌。请妥善保管令牌和配对二维码。`gotchagent login` 单独处理 Codex 账号登录。
2. 打开 `workspace`，发送一条消息。要接入同一个终端，运行 `gotchagent tmux attach -t workspace`。按 `Ctrl-b` 再按 `d` 可以离开终端并保持任务运行。
3. 从 Agent 打开的聊天会跟随终端切换。`/new` 开始新对话，`/resume` 打开历史选择器，`/resume <会话 ID>` 恢复指定对话。直接从历史列表打开的页面会停留在选中的会话。

如果服务在远程机器上，可在本机运行 `ssh -N -L 3006:127.0.0.1:3006 user@server`，然后打开上面的本机地址。Hub 默认只监听回环地址。

## 手机连接

从 [GitHub Releases](https://github.com/wenlong1019/GotchAgent/releases/latest) 下载签名 APK，支持 Android 8.0 及以上。为 Hub 配置手机可访问的 HTTPS 反向代理，转发到 `127.0.0.1:3006`，并支持 WebSocket 和 SSE。可用 `GOTCHAGENT_PUBLIC_URL` 设置外部地址。

在手机里输入 HTTPS 地址和令牌，或在通过 HTTPS 访问的 Web 设置中显示配对二维码并扫码。连接后可管理 Agent、切换对话、查看工具输出、处理审批和打开终端。本版 APK 未配置 Firebase，前台通过实时连接接收更新。详见[安卓说明](android/README.md)。

## 管理工作区

- **新增项目**　运行 `gotchagent init docs ~/projects/docs`，再用 `gotchagent restart` 加载新增授权。只登记愿意交给 Runner 的目录。
- **切换账号**　用 `gotchagent login --profile work` 登录独立的 Codex 配置。Web 和安卓端只列出节点上的配置名称。
- **管理 Agent**　默认命名空间的所有者可以点 `+` 选择在线节点、账号、授权目录、tmux 名称和模型。点 `•••` 编辑或移除。已有对话的 Agent 只能修改显示名称。移除条目会保留文件、历史和节点上的目录授权。在同一节点用原 ID 重新添加时，请沿用原配置。要更换目录或账号，请使用新 ID。
- **连接其他机器**　让远程 Runner 使用 `GOTCHAGENT_API_URL` 指向同一个 Hub，并提供对应命名空间的 `CLI_API_TOKEN`。在远程节点执行 `gotchagent runner start-sync --workspace-root /path/to/project`，在 Hub 侧选择该节点。详见[命名空间](docs/guide/namespace.md)。

npm 版的数据目录默认为 `~/.gotchagent`，源码版默认为项目内的 `.local/home`。可在所有相关终端将 `GOTCHAGENT_HOME` 设为同一绝对路径。旧版本的配置和会话不会自动迁移。切换前请停止旧服务并备份数据。

| 文件 | 用途 |
| --- | --- |
| [gotchagent.json](config/gotchagent.example.json) | Hub 上的 Agent 清单。节点 ID 对应 Runner 的 `settings.json`。 |
| [gotchagent-profiles.json](config/gotchagent-profiles.example.json) | 各节点的独立 Codex 目录。`apiKeyEnv` 填写环境变量名，密钥保留在节点上。 |
| `gotchagent-roots.json` | 本机允许 Runner 使用的工作目录。 |
| `gotchagent-bindings/` | Hub 保存的会话绑定与历史。 |
| `gotchagent.log` | 后台服务日志。 |

## 运行与升级

| 命令 | 作用 |
| --- | --- |
| `gotchagent status` | 查看 Hub 和 Runner 的运行状态 |
| `gotchagent restart` / `gotchagent stop` | 重启或停止本机托管服务 |
| `gotchagent serve` | 在前台运行，方便排查问题 |
| `gotchagent service install` / `uninstall` | 启用或移除 systemd 用户服务。安装前先停止手动启动的服务 |
| `gotchagent version` / `gotchagent check` | 查看当前版本或检查 npm 新版本 |
| `gotchagent update` / `gotchagent rollback` | 切换到新版或上一个托管版本 |
| `gotchagent auto-update on` / `off` | 开关自动安装。默认每小时检查更新，手动安装 |
| `gotchagent --help` | 查看其他命令和支持的 Agent |

托管更新会校验 npm 的 SHA-512 摘要，活跃会话和后台工作会延后升级。回滚只切换程序，升级前请备份数据库。可以用 `GOTCHAGENT_LISTEN_PORT` 更换监听端口。systemd 安装器会保留数据目录、端口和 `PATH`，其他环境变量请在用户服务中配置。

## 从源码运行

使用 Bun 1.4.4，在仓库根目录执行以下命令。示例将当前目录授权给 `workspace`，也可以替换为其他已存在的目录。

```bash
bun install --frozen-lockfile --ignore-scripts
./gotchagent build
./gotchagent init workspace "$PWD"
./gotchagent login
./gotchagent start
./gotchagent token
```

[CLI](cli/src/fleet/) 负责节点与终端，[Hub](hub/src/fleet/) 保存配置与绑定，[Web](web/src/fleet/) 和 [Android](android/) 使用[共享协议](shared/src/fleet.ts)。更多内容见[开发指南](CONTRIBUTING.md)与[数据说明](docs/privacy.md)。

```bash
bun typecheck
bun run test
bun run test:gotchagent --recovery --browser
bun run pack:gotchagent:all
```

端到端测试需要 Python 3、tmux、Codex CLI 和 Chromium，可通过 `GOTCHAGENT_CHROMIUM` 指定浏览器。测试使用临时目录和本地模拟模型。双架构 npm 包会写入 `dist/npm/`。

## 许可与来源

采用 [GNU AGPL v3](LICENSE)，第三方声明见 [NOTICE](cli/NOTICE)。

本项目 Fork 自 [HAPI](https://github.com/tiann/hapi)，感谢原作者和贡献者。
