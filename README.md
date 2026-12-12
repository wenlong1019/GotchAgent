# PaneFleet

PaneFleet 把 Linux 节点上的 Codex 工作目录组织成可重复打开的 Agent。点击网页里的 Agent，会进入它的 HAPI 聊天页；通过 SSH 接入固定的 tmux pane，会看到官方 Codex TUI。两端共享同一个 App Server 和原生 thread。Agent 名称、节点、目录、profile 和 tmux 名称均可配置。

[本地启动](#本地启动) · [配置示例](config/) · [仓库导航](#仓库导航) · [本机验收](#本机验收)

## 本地启动

需要 Bun 1.4.4、Node.js 22.16+（构建和测试工具）、tmux、Python 3（验收脚本）和支持共享协议的官方 Codex CLI（至少 0.154.0）。请自行安装这些工具。启动器会优先使用 `.local/bin`，该目录不随仓库分发。

```bash
# 全新检出时先安装依赖
bun install --frozen-lockfile --ignore-scripts

# 在项目根目录中执行；目录参数必须已存在
./panefleet build
./panefleet init workspace "$PWD"
./panefleet hub
```

在第二个终端启动同一节点的 Runner。

```bash
./panefleet runner start-sync --workspace-root "$PWD"
```

Hub 默认监听 `127.0.0.1:3006`。在服务器上运行时，可以从本机执行 `ssh -L 3006:127.0.0.1:3006 用户@服务器`，在本机浏览器打开 `http://127.0.0.1:3006` 并使用 Hub 的访问令牌登录。点击左侧 PaneFleet 中的 `workspace` 即可打开对话。在服务器的另一个 SSH 终端执行以下命令即可接入同一对话。

```bash
./panefleet tmux attach -t workspace
```

tmux 默认用 `Ctrl-b d` 分离终端。Runner 启动的 wrapper 持有引擎。退出附加的 TUI 后，再点击网页 Agent 可在原 pane 中重新接入。网页 Agent 跟随模式支持 `/new`、`/resume` 和 `/resume <HAPI session ID>`，终端可以直接使用原生命令。直接从普通会话列表打开的历史页面保留自己的位置。

## Agent、节点与认证

默认数据目录为项目的 `.local/home`。如需更换位置，请将 `HAPI_HOME` 设为绝对路径。重复调用 `init` 可以登记另一个本地 Agent，例如 `./panefleet init docs ~/projects/docs`。使用模型前，先为所选 profile 准备认证。例如，默认 profile 可以用以下命令登录。已有独立的 Codex 配置目录也可以直接填进 profile 的 `home`。

```bash
CODEX_HOME="$PWD/.local/home/profiles/default" codex login
```

默认的 `.local/` 已由 Git 忽略。自定义 `HAPI_HOME` 或 `CODEX_HOME` 时，建议选择仓库外的目录。请勿提交访问令牌、真实节点配置、登录文件、会话数据库或日志。分享配置示例时，请使用占位路径和环境变量名。

| 各节点 `HAPI_HOME` 下的文件 | 内容 |
| --- | --- |
| Hub 的 [`panefleet.json`](config/panefleet.example.json) | Agent 数组。每项包含 `id`、`name`、`namespace`、`machineId`、`profileId`、`cwd`、`tmux`，可选 `model`。 |
| Runner 的 [`panefleet-profiles.json`](config/panefleet-profiles.example.json) | 节点本地的 profile 映射。每项指定持久化 Codex 配置目录，可引用 Runner 环境中的 API key。 |
| Hub 的 `panefleet-bindings/` | 最近观察到的 runtime、当前 HAPI session、thread、切换版本、接入状态和关联历史。 |
| Runner 的 `panefleet/` | 固定 pane 和启动意图的本地记录。用于重复点击去重和重启后核对归属。 |

上表链接指向 [`config/`](config/) 中的示例，程序不会自动加载它们。手动配置时，把需要的条目合并到对应节点的文件中，替换示例中的 `machineId`、工作目录和 profile 路径。每个 `profileId` 都要对应目标 Runner 上的一个 profile，`cwd` 和 `home` 应指向已存在的绝对路径。

示例中的 `chat` 和 `api` 各有独立的 Codex 目录，保存各自的登录信息和模型设置。使用 `api` 时，按所用 provider 的要求配置 `config.toml`，并在 Runner 环境中设置 `PANEFLEET_API_KEY`。Runner 将它映射为该子进程的 `OPENAI_API_KEY`。

多节点部署中，各节点以相同 Hub 地址 `HAPI_API_URL` 和对应 namespace 的 CLI 令牌注册。将 Agent 条目写入 Hub 的配置文件，`machineId` 取自目标 Runner 的 `settings.json`。配置里的路径和 tmux 名称都在目标节点解释。Runner 配置的 workspace roots 同样适用于 PaneFleet。

## 运行语义

- 同一 Agent 的启动意图使用稳定的 HAPI session ID。Runner 按节点上的 tmux 名称加锁。会话选择包含 runtime、session、原生 thread 和版本。切换待确认时，网页显示重新接入状态。
- 网页 `/new` 通过当前引擎创建新 thread，pane supervisor 重新接入目标 thread。终端导航通过固定 pane 专属的 Unix socket 更新绑定。跟随页面在终端确认后切换，普通历史页可以继续阅读。
- 已有手动 `hapi codex` 可在单一活动根对话、同一配置目录和 namespace，且官方 TUI 可验证地处于目标 pane 前台时打开原会话。此类手动会话沿用 HAPI 原有导航。普通 `codex` 或其他程序占用目标 pane 时，打开操作报告冲突。
- Runner 无法确认一次启动的结果时保留记录。重新打开只尝试确认和接入。原引擎已确认退出且有持久绑定时，Runner 使用相同 profile 尝试从当前会话历史恢复。恢复后的 runtime ID 会改变。
- 网页显示受管 Codex 正文的增量预览。完成事件到达后，由 HAPI 保存最终正文。工具调用、审批、队列、历史消息继续使用 HAPI 的传输协议。

## 仓库导航

从根目录的 [`panefleet`](panefleet) 启动。PaneFleet 功能按所属工作区组织，跨端请求和状态定义统一放在 [`shared/src/paneFleet.ts`](shared/src/paneFleet.ts)。

| 目录 | 主要内容 |
| --- | --- |
| [`cli/src/panefleet/`](cli/src/panefleet/) | `init.ts` 登记本地 Agent，`runner.ts` 处理启动和恢复，`terminal.ts` 管理固定 pane 的接入。 |
| [`hub/src/panefleet/`](hub/src/panefleet/) | `routes.ts` 处理 `/api/fleet`，`store.ts` 读取 Agent 配置并保存会话绑定。 |
| [`web/src/panefleet/`](web/src/panefleet/) | `FleetAgents.tsx` 显示侧栏，`useFleetSession.ts` 跟随终端切换并在发送前核对会话。 |
| [`scripts/dev/`](scripts/dev/)、[`scripts/tooling/`](scripts/tooling/) | 跨工作区的开发脚本和辅助工具。各包的构建脚本保留在包内的 `scripts/`。 |
| [`e2e/panefleet/`](e2e/panefleet/) | PaneFleet 本机验收脚本和浏览器操作。其他浏览器测试及专项配置见 [Web 测试说明](web/README.md#tests)。 |

## 本机验收

```bash
bun run test:panefleet

# 构建后可同时验证恢复和浏览器交互
bun run test:panefleet --recovery --browser
```

验收启动临时 Hub、Runner、tmux 和官方 Codex CLI。模型端是回环地址上的模拟 Responses 服务。它检查非零 tmux 默认编号、占用冲突、并发打开、网页和 TUI 双向消息、增量预览、双端切换以及 Hub 的历史绑定。使用 `--recovery` 会额外验证引擎退出后的历史恢复和对手动启动的 HAPI 会话的接入。使用 `--browser` 可额外验证实际网页；Playwright 可使用已有的 Chromium，路径通过 `PANEFLEET_CHROMIUM` 指定。

## 来源与许可

PaneFleet 基于 [HAPI 提交 `bea661ca`](https://github.com/tiann/hapi/commit/bea661caae6d85f302b5b90e88cb81a5f8c915fe)。上游的 CLI、Runner、Hub、Web 和共享协议均保留在对应 workspace 中。PaneFleet 的新增代码沿用仓库的 [GNU AGPL v3 许可证](LICENSE)。HAPI 功能可参考[上游使用指南](docs/guide/how-it-works.md)。
