# Development tasks and Codex limits

[Documentation index](../README.md)

## Voice input for development tasks in VS Code projects

In the **Development** tab of the right panel, choose an agent and enter the full path to the
project folder. Mika remembers your selection. Type the task into the panel or say “Mika,
development task, fix the save error and run the tests.” The transcript appears as an editable
draft. Use **Start task** or say “Mika, start development task” to submit it. The draft stays
in the field after submission so you can edit and reuse it. Customize phrases, replies and
animations in **Event reactions** under **Development - draft task** and **Development - start task**.

A direct command passes the transcript straight to the selected agent. With the conversation
model and its local tools enabled, you can phrase it more freely, for example “Mika, ask
Claude Code to fix saving.” The model selects the agent and the tool copies the original text
into the draft. You can adjust the selection in the panel before submitting. Running a task uses
the selected agent’s sign-in and any applicable quota.

- **Claude Code** uses the `claude-agent-acp` adapter on PATH. The adapter is available as a
  standalone Windows package or through `npm install -g @agentclientprotocol/claude-agent-acp`.
  [Installing the adapter](https://github.com/agentclientprotocol/claude-agent-acp)
- **Codex** uses a signed-in `codex` on PATH and a separate App Server session governed by your
  Codex permissions. [Codex App Server](https://learn.chatgpt.com/docs/app-server)
- **GitHub Copilot** uses a signed-in `copilot` on PATH with ACP support.
  [Copilot CLI and ACP](https://docs.github.com/en/copilot/reference/copilot-cli-reference/acp-server)

Mika shows task status, approval requests, command output and files or diffs reported by the
agent. It shows the exit code when the agent reports one. Click **Stop task** to interrupt
the run. Open the project or any reported file that exists through `code` on PATH. In Git
projects, use **Source Control** to see the complete working tree status. The session runs
in the local agent and sees saved files. Include the active file’s name or describe the
selected code in the task.

## Monitoring Codex limits

In **Codex usage monitoring**, you can track the five-hour and weekly limits. The remaining credit
balance appears below them when Codex provides it. Mika uses the installed Codex CLI and its signed-in
account. This account and its limits can differ from those for chat in Mika. The panel covers Codex
limits and is disabled by default.

The monitor runs one hidden `codex app-server --stdio` child process, initializes its JSON-RPC
connection and only reads account information and `account/rateLimits/read`. It refreshes on
`account/rateLimits/updated` notifications and polls about every 60 seconds. Monitoring runs no AI
tasks, signs in no new account, stores no tokens and leaves Codex processes and settings in VS Code
alone. The monitor reconnects automatically after disconnection and shuts down its child process
when disabled or when the server stops.

Each limit warns separately when remaining capacity falls **below 20%**, **below 10%**, and to **0%**.
If several thresholds are crossed at once, only the most severe warning plays. The notification history immediately records the limit type and
remaining capacity, even while the interface is closed. Threshold history
survives restarts in `.local/codex-limit-alerts.json`, which contains account fingerprints, reset
times and reached thresholds. A fresh server response confirms a new window. Elapsed time alone is insufficient. Unknown, incomplete or
expired data appear unavailable and do not trigger warnings.

**Limit warning text** edits the same conversation-language reaction as **Codex - usage limit warning**
in the event editor. Manual language regeneration can include this text. Monitoring itself generates no
translations. The template accepts `{limit}`, `{remaining}` and `{reset}` and standard ICU gender
variants. Warnings use standard event playback with the assigned animations and voice. The process
continues monitoring when the interface is closed and queued reactions play when it reconnects.
An explicitly empty event library stays empty.
