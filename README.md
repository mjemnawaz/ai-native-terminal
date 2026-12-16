# AI Native Terminal

A terminal built for working with AI coding agents. Run several [Claude Code](https://claude.com/claude-code) sessions side by side, give each one a name, resume past sessions from a dropdown, and get a nudge the moment one needs you.

> **Status:** working app. Workspaces, named sessions, live status, alerts and drag-and-drop all work today; the unchecked items below are still on the roadmap.

![Demo: workspaces, the floating terminal switcher, and drag-and-drop reordering](docs/media/demo.gif)

_Workspaces as top-bar tabs, a floating switcher for the terminals inside each one, and phone-style drag-and-drop to reorder or move a terminal to another workspace._

## Features

- [x] Named sessions: start with `claude --session-id <uuid> --name <name>`, restore with `claude --resume`
- [x] **Workspaces**: one tab per workspace (single-line, scrolls sideways like VS Code; drag to reorder, or drop one onto another to merge them; minimize one to just its coloured emoji with the − button, and expand it with +), each with its own emoji and optional background colour (terminals can be colour-coded too), holding as many terminals as you like (like Chrome tab groups, to cut clutter)
- [x] **Floating switcher**: a draggable chip on the right edge expands on hover into small squares, one per terminal; click to switch, double-click to rename
- [x] The switcher column scrolls and never outgrows the window; **drag a square to reorder** terminals, or **drop it on another workspace's tab** to move it there (appended to the end and open)
- [x] **Colour-coding**: tint a workspace tab's background from its emoji picker, or a terminal's square (and text) via the small circle on its hover name tag
- [x] Rename workspaces and terminals in place; everything is restored on launch (older flat tab lists are migrated automatically)
- [ ] Dropdown of past and running sessions (name, directory, last activity)
- [x] Live status dot per session: working, waiting for input, done (via Claude Code hooks)
- [x] Notification sound + OS notification + tab highlight when a background session needs you
- [x] Floating emote burst (and a softer chime) when a session needs you, **from any workspace**: the burst uses the source workspace's emoji, with a glow in the terminal's (or workspace's) colour, so you can see where it came from, and the bubble follows to that terminal's square and workspace tab. Terminals you're not looking at also get a small **alert icon** hanging below the chip (the burst's emoji flies into it; stacked oldest-first, fanning out on hover); click one to jump straight to that workspace and terminal
- [ ] Split panes and saved workspaces

## How status detection works

Claude Code [hooks](https://code.claude.com/docs/en/hooks.md) POST events to a loopback-only HTTP server inside the app. Each Claude tab is launched with its own `--settings` file (mode 0600) containing a per-tab URL and secret token, so your global settings are never touched and one session can't spoof another.

| Hook event                                                        | Status            |
| ----------------------------------------------------------------- | ----------------- |
| `UserPromptSubmit`, `PostToolUse`, `PermissionDenied`             | working           |
| `PermissionRequest` (instant), `Notification` (backup, ~6s later) | waiting for input |
| `Stop`                                                            | done: your turn   |
| `SessionEnd`                                                      | idle              |

Verified against Claude Code 2.1.346 in a real interactive session. The state machine lives in `src/main/hooks/status.ts` and is unit tested.

## Tech stack

Electron, React, TypeScript, Vite (electron-vite), xterm.js, node-pty.

```
src/
  main/      Electron main process: windows, PTYs, hook server
  preload/   Narrow, context-isolated IPC bridge
  renderer/  React UI: workspace tabs, floating switcher, terminals, alerts
  shared/    Pure, unit-tested logic shared by both sides: workspace model, alert rules, layout math
```

## Getting started

Requires Node 20+ and a C/C++ toolchain (Xcode Command Line Tools on macOS) for `node-pty`.

```bash
npm install
npm run dev
```

Other scripts: `npm test`, `npm run build`, `npm run lint`, `npm run typecheck`, `npm run package`.

Manual test plan: [`docs/MANUAL_TESTING.md`](docs/MANUAL_TESTING.md).

## License

MIT
