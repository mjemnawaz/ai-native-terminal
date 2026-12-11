# AI Native Terminal

A terminal built for working with AI coding agents. Run several [Claude Code](https://claude.com/claude-code) sessions side by side, give each one a name, resume past sessions from a dropdown, and get a nudge the moment one needs you.

> **Status:** early scaffold. A tabbed terminal works today; the Claude-aware features below are on the roadmap.

<!-- TODO: add demo GIF here -->

## Planned features

- [x] Named sessions: start with `claude --session-id <uuid> --name <name>`, restore with `claude --resume`
- [x] Rename tabs (double-click) and restore your open tabs on launch
- [ ] Dropdown of past and running sessions (name, directory, last activity)
- [ ] Live status per session: working, waiting for input, done
- [ ] Notification sound + OS notification when a background session needs you
- [ ] Floating emote overlay when the focused session needs you
- [ ] Split panes and saved workspaces

## How status detection will work

Claude Code [hooks](https://code.claude.com/docs/en/hooks.md) (`Notification`, `Stop`, `UserPromptSubmit`) POST events to a local server in the app. Each session is launched with its own `--settings` hook config, so your global settings are never touched. `~/.claude/sessions/*.json` serves as a fallback signal.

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
