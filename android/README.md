# GotchAgent Android

GotchAgent 的原生 Android 客户端使用 Kotlin 和 Jetpack Compose。支持 Android 8.0（API 26）及以上，包名为 `app.gotchagent.companion`。下载入口为 [GitHub Releases](https://github.com/wenlong1019/GotchAgent/releases/latest)。新版与旧版应用将分别安装，首次启动需要重新配对。

## 配对与使用

1. 按[项目说明](../README.md)启动 Hub 与 Runner。手机需要一个可访问的 HTTPS 地址。反向代理需转发 REST、SSE 和 WebSocket。
2. 在手机中填写 Hub 的 HTTPS 地址和 `gotchagent token` 显示的令牌，或扫描 Web 设置中的配对二维码。`gotchagent://bind` 配对链接也包含令牌，请勿分享。
3. 首页列出在线节点和 Agent。点卡片进入会话，点 `•••` 编辑或移除。默认命名空间的所有者可以点 `+` 在在线节点上添加 Agent，选择已登记的 Codex 账号和授权工作目录。
4. 从卡片进入的会话跟随对应的 tmux 终端。可新建对话、回到历史记录、处理权限请求、查看工具输出或打开终端。通过普通会话列表打开的页面保持在选中的对话。
5. 失去连接时检查节点是否在线，确认后重新接入。若服务已切换对话，客户端会阻止向旧会话发送草稿。

公开 APK 未包含 Firebase 项目配置，前台通过 REST 和 SSE 同步。后台推送需要自行配置匹配的 Firebase 项目。公开 APK 使用二维码或令牌登录，设置中可查看和撤销通行密钥。自建版本配置好认证域名与应用 ID、签名证书的关联后，可用 `-PgotchagentNativePasskeys=true` 启用原生通行密钥注册和登录。

## 模块

- `app` 包含首页、Agent 管理、聊天、审批、文件、终端、设置和导航。
- `core/data` 负责认证、网络请求、实时连接和状态存储。
- `core/protocol` 定义协议模型、校验和聊天渲染逻辑。测试与 [Web 生成的样例](../shared/fixtures/) 对照。
- [共享客户端协议](../docs/api/client-contract/index.md)描述同步和认证，[Agent 协议](../shared/src/fleet.ts)定义请求与状态。界面提供中文、英文、日文和俄文。

## 本地构建

安装 JDK 21、Android SDK 36 和 Build Tools 35.0.0。设置 `ANDROID_HOME` 或在本目录的 `local.properties` 填写 `sdk.dir`。以下命令均在 `android/` 下运行。

```bash
./gradlew :core:protocol:test :core:data:testDebugUnitTest :app:testDebugUnitTest
./gradlew :app:assembleDebug :app:lintDebug
./gradlew :app:recordRoborazziDebug --tests '*FleetPanelTest'
```

调试 APK 位于 `app/build/outputs/apk/debug/`，界面测试图位于 `app/build/outputs/roborazzi/specimens/`。连接设备或启动模拟器后可执行 `./gradlew :app:connectedDebugAndroidTest`。从仓库根目录使用 `bun run gen:fixtures` 更新共享样例。

## 发布签名

从 [GitHub Releases](https://github.com/wenlong1019/GotchAgent/releases) 下载的 GotchAgent 0.10.0 APK 可用 `apksigner verify --verbose --print-certs <apk>` 验证。签名证书的 SHA-256 指纹如下。

```text
47:18:C9:31:DD:E9:3C:A7:C1:0F:0A:C5:4E:35:96:3B:EA:98:6E:67:4A:1D:2F:5D:C7:54:B1:7E:A6:00:D8:93
```

在仓库外保存签名密钥和口令，通过下列环境变量传入构建进程。

| 环境变量 | 含义 |
| --- | --- |
| `GOTCHAGENT_UPLOAD_KEYSTORE` | 私有签名文件的绝对路径 |
| `GOTCHAGENT_UPLOAD_KEYSTORE_PASSWORD` | 签名文件口令 |
| `GOTCHAGENT_UPLOAD_KEY_ALIAS` | 密钥别名，默认 `upload` |
| `GOTCHAGENT_UPLOAD_KEY_PASSWORD` | 密钥口令，默认沿用签名文件口令 |

在完整 Git 检出中执行 `./gradlew :app:assembleRelease`。APK 位于 `app/build/outputs/apk/release/`。`versionCode` 取自 Git 提交数，`versionName` 可使用 `-PgotchagentVersionName` 设置。请私下备份签名密钥和口令，以便后续版本沿用同一签名。

## 可选推送

自建推送时，请为此应用 ID 创建 Firebase 项目，在本地提供 `app/google-services.json`，并在 Hub 设置同项目的 `FCM_SERVICE_ACCOUNT_PATH` 和 `GOTCHAGENT_ANDROID_PUSH=fcm`。也可以配置[自己的加密推送服务](../relay/README.md)。请勿提交或分发服务账号、签名文件及口令。
