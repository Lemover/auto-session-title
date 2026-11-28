# 会话命名

在会话输入框上方点击 **Session title**。插件会把当前会话的全部用户 prompt 按顺序编号，交给 `dsh`。`dsh` 根据最新一组同任务的消息确定目录和短任务名，例如 `xs-conflict-1: 解决 PR 合并冲突`。可直接编辑建议，点击 **Confirm** 后保存。

「在新的 Git worktree xs-conflict-1 中处理冲突」也会作为目录选择。目录不明确时，使用会话默认的目录名。工作区只有当前一个会话时，确认会同时更新侧栏条目。

需要 Paseo 0.16.1 或更高版本，以及 daemon 主机上的 `paseo` CLI。配置好 `dsh headless` 后，点击按钮时用户 prompt 会发给 `dsh` 配置的模型服务。调用失败时，弹窗会用本地规则提供建议。
