# Paseo 会话命名

1. 在当前会话的输入框上方，点击 **Session title**。
2. 检查预填的标题，例如 `xs-feature: 分析 commit_w_delay`。可直接修改输入框里的文字。
3. 点击 **Confirm** 保存，或点击 **Cancel** 退出编辑。

点击 **Session title** 后，插件将当前会话的所有用户 prompt 从早到晚编号，通过标准输入交给 Paseo daemon 主机上的 `dsh headless`。`dsh` 从末尾找出围绕同一任务的一组消息，结合其中的追问和修正起一个短标题。更早的消息只用来理解这组消息里的指代。插件再加上目录前缀。例如，先发「请分析 `commit_w_delay`」，再发「重点看 ROB 的阻塞」，可以得到 `xs-feature: 分析 ROB 提交阻塞`。

生成建议使用 `dsh` 已配置的模型服务，该服务会接收编号后的用户 prompt。若 `dsh` 缺失或调用失败，弹窗会显示提示，并用本地规则提供可编辑的建议。

标题前缀采用最近明确指定的目录，例如「工作目录为 `/work/xs-feature`」或 `cwd: xs-feature`。未指定时使用会话的默认工作目录名。发送「工作目录是默认工作目录」可恢复默认目录。目录值包含空格时，请用反引号或引号括住。

确认后更新当前会话标签。如果工作区只有这个会话，侧栏条目也使用同一个标题。同一工作区中的多个会话各自使用独立的标签。

## 从 GitHub 安装

需要 Paseo 0.16.1 或更高版本，且 daemon 的 `PATH` 中能找到 `paseo`。在连接目标 daemon 的 Paseo CLI 中执行。

```sh
paseo plugin install github:Lemover/auto-session-title
paseo plugin ls session-titles
```

也可以把 `github:Lemover/auto-session-title` 填入支持 GitHub 来源的 Paseo 插件安装入口。

模型命名要求 daemon 的 `PATH` 中能找到已配置模型的 DeepSeek Harness CLI。可用 `dsh headless --help` 检查，已在 `0.2.1-rc.5` 上验证。

## 从本地源码安装

在运行 Paseo daemon 的主机上，进入这个仓库并执行。

```sh
paseo plugin install "$PWD"
```

本地源码有更新时执行 `paseo plugin reload session-titles`。从 GitHub 安装的版本可执行 `paseo plugin update session-titles` 检查和应用更新。
