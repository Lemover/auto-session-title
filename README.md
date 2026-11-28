# Paseo 会话自动命名

在 Paseo 中发送任务后，插件会把会话标题更新为 `工作目录名: 任务短标题`。例如发送「你的工作目录是 xs-feature。请分析 `commit_w_delay` 的具体实现」，标题会变成 `xs-feature: 分析 commit_w_delay`。同一目录里处理不同任务的会话会各自更新标题。

插件优先使用提示词中最近明确指定的工作目录，例如「工作目录为 `/work/xs-feature`」或 `cwd: xs-feature`。这项指定会沿用到后续消息。未指定时使用该会话的默认工作目录名。发送「工作目录是默认工作目录」可恢复默认目录。目录值包含空格时，请用反引号或引号括住。

插件用本地规则从近期用户消息里提取最近一条明确的任务描述。「继续」或「解释一下这个」这类依赖上下文的消息会保留原任务。标题最多 60 个字符。已有会话继续发送消息后也会更新。

## 从 GitHub 安装

需要 Paseo 0.16.1 或更高版本，且 daemon 的 `PATH` 中能找到 `paseo`。仓库发布后，把 `OWNER` 换成发布者的 GitHub 用户名或组织名，在连接目标 daemon 的 Paseo CLI 中执行。

```sh
paseo plugin install github:OWNER/paseo-session-titles
paseo plugin ls session-titles
```

也可以把同一个 `github:OWNER/paseo-session-titles` 填入支持 GitHub 来源的 Paseo 插件安装入口。

## 从本地源码安装

在运行 Paseo daemon 的主机上，进入这个仓库并执行。

```sh
paseo plugin install "$PWD"
```

本地源码有更新时执行 `paseo plugin reload session-titles`。从 GitHub 安装的版本可执行 `paseo plugin update session-titles` 检查和应用更新。需要暂停自动命名时执行 `paseo plugin disable session-titles`，恢复时执行 `paseo plugin enable session-titles`。
