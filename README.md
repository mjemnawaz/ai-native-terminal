# AI Native Terminal

A terminal built for working with AI coding agents. Run several [Claude Code](https://claude.com/claude-code) sessions side by side, give each one a name, resume past sessions from a dropdown, and get a nudge the moment one needs you.

> **Status:** early scaffold. A tabbed terminal works today; the Claude-aware features below are on the roadmap.

<!-- TODO: add demo GIF here -->

## Planned features

- [x] Named sessions: start with `claude --session-id <uuid> --name <name>`, restore with `claude --resume`
- [x] Rename tabs (double-click) and restore your open tabs on launch
- [ ] Dropdown of past and running sessions (name, directory, last activity)
- [x] Live status dot per session: working, waiting for input, done (via Claude Code hooks)
- [x] Notification sound + OS notification + tab highlight when a background session needs you
- [x] Floating emote overlay (and a softer chime) when the session you're watching needs you
- [ ] Split panes and saved workspaces

## How status detection will work

Claude Code [hooks](https://code.claude.com/docs/en/hooks.md) POST events to a loopback-only HTTP server inside the app. Each Claude tab is launched with its own `--settings` file (mode 0600) containing a per-tab URL and secret token, so your global settings are never touched and one session can't spoof another.

| Hook event | Status |
|---|---|
| `UserPromptSubmit`, `PostToolUse`, `PermissionDenied` | working |
| `PermissionRequest` (instant), `Notification` (backup, ~6s later) | waiting for input |
| `Stop` | done: your turn |
| `SessionEnd` | idle |

Verified against Claude Code 2.1.346 in a real interactive session. The state machine lives in `src/main/hooks/status.ts` and is unit tested.

## Tech stack

Electron, React, TypeScript, Vite (electron-vite), xterm.js, node-pty.

```
src/
  main/      Electron main process: windows, PTYs, (soon) hook server
  preload/   Narrow, context-isolated IPC bridge
  renderer/  React UI: tabs, terminals
  shared/    Types shared across processes
```

## Getting started

Requires Node 20+ and a C/C++ toolchain (Xcode Command Line Tools on macOS) for `node-pty`.

```bash
npm install
npm run dev
```

Other scripts: `npm test`, `npm run build`, `npm run lint`, `npm run typecheck`, `npm run package`.

## License

MIT
