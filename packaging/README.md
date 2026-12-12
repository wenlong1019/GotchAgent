# GotchAgent

在浏览器、安卓手机和 Linux tmux 终端中继续同一条 Codex 对话。

[使用说明和源码](https://github.com/wenlong1019/GotchAgent) · [下载安卓 APK](https://github.com/wenlong1019/GotchAgent/releases/latest)

## 安装

准备 Linux x64 或 arm64、Node.js 22.16+、npm、tmux、ps 和官方 Codex CLI 0.154.0+。在要授权的项目目录中运行以下命令。

```bash
npm install -g gotchagent
gotchagent init
gotchagent login
gotchagent start
gotchagent token
```

打开 [本机工作区](http://127.0.0.1:3006)，输入最后一条命令显示的令牌，选择 `workspace`。在终端运行 `gotchagent tmux attach -t workspace` 可以接入同一对话。远程访问可用 SSH 端口转发，安卓客户端需要 HTTPS。请妥善保管令牌。

## 常用命令

- 用 `gotchagent init docs /path/to/docs` 登记其他项目，`gotchagent restart` 加载新增目录授权。用 `gotchagent login --profile work` 登录另一个账号。
- 用 `gotchagent status` 查看状态，`gotchagent stop` 停止本机服务。先停止手动服务，再用 `gotchagent service install` 启用 systemd 用户服务。
- 用 `gotchagent check` 检查版本，`gotchagent update` 更新，`gotchagent rollback` 切回上一版程序。回滚不会还原数据库，请先备份数据。
- 用 `gotchagent auto-update on` 开启空闲时自动更新，`gotchagent auto-update off` 关闭。默认仅检查更新。
- 默认数据目录为 `~/.gotchagent`，可用绝对路径 `GOTCHAGENT_HOME` 更改。后台日志在该目录的 `gotchagent.log`。

采用 [GNU AGPL v3](https://github.com/wenlong1019/GotchAgent/blob/main/LICENSE)。

本项目 Fork 自 [HAPI](https://github.com/tiann/hapi)，感谢原作者和贡献者。
