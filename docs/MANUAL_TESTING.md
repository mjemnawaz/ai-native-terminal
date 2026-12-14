# Manual Testing Suite

Covers everything the app does today: tabbed shells, named Claude sessions, tab rename, and workspace restore. Automated tests (`npm test`) cover the logic modules; this suite covers the UI and the Electron/PTY integration that they can't.

**Run time:** ~30 minutes for the full suite, ~5 minutes for the smoke test (section 1).

## Setup

```bash
npm install
npm run dev
```

Useful commands used below:

| Purpose | Command |
|---|---|
| Saved sessions file | `cat ~/Library/Application\ Support/ai-native-terminal/sessions.json` |
| Reset alert settings | DevTools console: `localStorage.removeItem('ant.alertPrefs')`, then reload |
| Reset saved state | quit the app, then `rm ~/Library/Application\ Support/ai-native-terminal/sessions.json` |
| List Claude transcripts | `ls ~/.claude/projects/*/*.jsonl` |
| List running processes from the app | `pgrep -fl "claude\|zsh"` |

**Reset saved state before each section marked ⟲.** Mark each case Pass / Fail / Blocked and note the date and macOS version at the bottom.

---

## 1. Smoke test (run first)

| ID | Steps | Expected |
|---|---|---|
| S1 | ⟲ Reset state, run `npm run dev` | Window opens, dark theme, one tab "Shell 1" with a `$` icon, active |
| S2 | Type `echo hello` + Enter | `hello` printed, cursor returns to a prompt |
| S3 | Click `+` | Second tab "Shell 2" appears and becomes active, with a working prompt |
| S4 | Click ✦ New Claude session → Start (defaults) | Third tab "Claude" with a ✦ icon; Claude Code starts in the terminal |
| S5 | Quit the app (⌘Q), relaunch | All three tabs return |

If S1–S5 fail, stop and fix before continuing.

## 2. Shell tabs

⟲ Reset state.

| ID | Steps | Expected |
|---|---|---|
| T1 | Launch the app | Exactly one tab; shell starts in your home directory (`pwd`) |
| T2 | Click `+` three times | Tabs are named Shell 2, 3, 4; each new tab is active |
| T3 | In tab A run `cd /tmp`, switch to tab B, run `pwd` | Tab B is still in home: shells are independent |
| T4 | Run `sleep 60` in tab A, switch away and back | Output and the running command are preserved; typing still works after it finishes |
| T5 | Run `seq 1 2000` | Output scrolls; scrollback works with trackpad/mouse wheel |
| T6 | Run `vim` (or `top`), then quit it | Full-screen app renders correctly and restores the screen on exit |
| T7 | Run `exit` (or Ctrl+D) in a tab | The tab closes automatically; other tabs are unaffected; no crash dialog |
| T7b | Run `false`, then `exit` (exit code 1) | The tab stays open and shows `[process exited with code 1]` |
| T7c | Close the only tab with `exit` | A fresh shell tab opens (the window is never empty) |
| T8 | Click × on a middle tab | Tab closes; focus moves to the last remaining tab; other tabs unaffected |
| T9 | Close every tab one by one | When the last closes, a fresh shell tab appears (the window is never empty) |
| T10 | Type unicode and emoji (`echo héllo 你好 🎉`) | Characters render correctly |
| T11 | Paste multi-line text into the prompt | Pasted as typed; no stray characters |
| T12 | Press Ctrl+C during `sleep 60` | Command interrupted |
| T13 | Run `echo $TERM` | `xterm-256color` |
| T14 | Run `ls --color=auto` or `ls -G` | Colors render |
| T15 | Launch with `npm run dev` and open a new tab, or relaunch | The terminal shows only a fresh prompt: **no `[process exited]` line above it** (regression: dev-mode double mount leaked a dead shell's exit event) |
| T16 | Click another tab | Cursor is in that terminal immediately; typing works with no extra click |
| T17 | Click `+` or finish the New Claude session dialog | Cursor is in the new tab's terminal; typing works immediately |
| T18 | Click the tab you're already on | Cursor returns to the terminal |
| T19 | Close a tab, cancel the dialog (Esc), or finish a rename | Cursor ends up in the active terminal each time |
| T20 | Double-click a tab to rename | Rename input keeps focus (the terminal must not steal it) |
| T21 | Click `+` three times, quit, relaunch, click `+` again | Names are Shell 2, 3, 4, then Shell 5: unique, never a repeated "Shell 1" |
| T22 | Fresh state (⟲), launch in dev mode, quit, relaunch | Exactly one tab both times (no duplicate initial shell saved) |

## 3. Resize and layout

| ID | Steps | Expected |
|---|---|---|
| R1 | Drag the window smaller and larger | Terminal reflows to fill the window; no clipped or blank area |
| R2 | In a tab run `tput cols; tput lines`, resize, run again | Values change to match the new size |
| R3 | Resize while a *background* tab is open, then switch to it | That tab is correctly sized on switch (no tiny/cut-off terminal) |
| R4 | Run `vim`, resize the window | Vim redraws to the new size |
| R5 | Maximize and enter full screen (green button) | Layout stays intact |
| R6 | Drag the window by the empty tab-bar area | Window moves; clicking a tab or button does **not** drag |
| R7 | (macOS) Check the traffic-light buttons | They don't overlap the first tab |

## 4. New Claude session

⟲ Reset state. Requires `claude` installed and logged in.

| ID | Steps | Expected |
|---|---|---|
| C1 | Click ✦ New Claude session | Dialog opens with Name empty (focused) and Directory `~` |
| C2 | Press Esc | Dialog closes; no tab added |
| C3 | Reopen, click the dark backdrop | Dialog closes; no tab added |
| C4 | Reopen, click inside the dialog | Dialog stays open |
| C5 | Name `API refactor`, leave directory, press Enter | Tab "API refactor" with ✦; terminal runs `claude --session-id <uuid> --name 'API refactor'`; Claude starts in your home directory |
| C6 | Leave name blank, click Start | Tab named "Claude"; command has no `--name` (check the visible command line) |
| C7 | Click Browse… and pick a folder | Directory field updates to that path |
| C8 | Click Browse…, then Cancel | Directory field is unchanged |
| C9 | Start a session in a chosen directory, then ask Claude to run `pwd` (or type `!pwd`) | Reports the chosen directory |
| C10 | Type a nonexistent path (`/nope/nada`) and Start | Falls back to your home directory; no error, no blank terminal |
| C11 | Enter a name with quotes: `it's "quoted"` | Tab created; command is safely quoted; Claude shows the name as typed |
| C12 | Enter a name with shell syntax: `$(touch /tmp/pwned); echo hi` | Treated as plain text. **`/tmp/pwned` must not exist afterward** |
| C13 | Enter a very long name (200+ characters) | Tab and dialog don't break the layout |
| C14 | Enter an emoji name `🚀 launch` | Displays correctly |
| C15 | Send a prompt in Claude, check `ls ~/.claude/projects/*/*.jsonl` | A transcript exists whose filename is the session UUID |
| C16 | In Claude, run `/resume` or look at the session name | The name you gave is shown |
| C17 | Exit Claude (`/exit` or Ctrl+D twice) | You're left at a working shell prompt in the same tab |
| C18 | Start two Claude sessions in different directories | Independent conversations; each shows its own name |
| C19 | Rapidly click Start twice (or Enter twice) | Only one tab is created |

## 5. Rename

⟲ Reset state.

| ID | Steps | Expected |
|---|---|---|
| N1 | Double-click a tab name | Name becomes an input with the text selected |
| N2 | Type a new name, press Enter | Tab shows the new name |
| N3 | Double-click, type a name, click elsewhere | Rename is saved (commit on blur) |
| N4 | Double-click, type a name, press Esc | Original name is kept |
| N5 | Double-click, clear the field, press Enter | Original name is kept (blank rejected) |
| N6 | Rename to the same name | No change, no error |
| N7 | Rename to only spaces | Original name is kept |
| N8 | Click inside the rename input | Tab does not switch or lose the input |
| N9 | Rename while the terminal is running a command | Terminal is **not** restarted or cleared (output and process preserved) |
| N10 | Rename a tab, then check `sessions.json` | New name is saved |
| N11 | Rename a Claude tab, quit, relaunch | New name persists on the tab |
| N12 | Rename a Claude tab, then resume it | Tab shows the new name. Note whether Claude's own `/resume` list still shows the *original* name (known limitation: only the tab name changes) |
| N13 | Start rename and click × on the same tab | Tab closes cleanly; no error |

## 6. Persistence and restore

⟲ Reset state.

| ID | Steps | Expected |
|---|---|---|
| P1 | Create: 1 shell, 1 Claude session "A" (send a prompt), 1 Claude session "B" (send no prompt). Quit with ⌘Q, relaunch | Three tabs return, in the same order, with the same names and icons |
| P2 | After P1, check "A" | Terminal runs `claude --resume <uuid>` and the previous conversation is restored |
| P3 | After P1, check "B" (never prompted) | Starts a fresh session with `--session-id` (no "No conversation found" error) |
| P4 | Close a tab, quit, relaunch | The closed tab does **not** return |
| P5 | Rename a tab, quit, relaunch | Renamed name is kept |
| P6 | Check `sessions.json` after each action | Valid JSON array; entries match the open tabs |
| P7 | Close the window with the red button (not ⌘Q), reopen from the Dock | Tabs return (macOS keeps the app alive) |
| P8 | Force-quit during activity (`pkill -9 -f ai-native-terminal/node_modules/electron`), relaunch | App starts; `sessions.json` is valid JSON (no half-written file); no `sessions.json.tmp` left over |
| P9 | Quit, corrupt the file: `echo '{ not json' > ~/Library/Application\ Support/ai-native-terminal/sessions.json`, relaunch | App starts with a single fresh shell tab; no crash |
| P10 | Quit, replace the file with `[{"id":1},null,"x"]`, relaunch | Same as P9: bad entries ignored, fresh tab created |
| P11 | Quit, delete the file, relaunch | One fresh shell tab |
| P12 | Save a Claude tab with cwd `/tmp/gone` (create the dir first, then delete it after quitting), relaunch | Tab opens in your home directory instead of failing |
| P13 | Quit, delete the Claude transcript for session "A" from `~/.claude/projects/`, relaunch | "A" starts a new session with `--session-id` instead of a resume error |
| P14 | Open ~10 tabs, quit, relaunch | All 10 restore and all start shells (watch for slow startup) |

## 7. Process lifecycle and cleanup

| ID | Steps | Expected |
|---|---|---|
| L1 | Open 3 tabs, note `pgrep -fl zsh`, close one tab | One fewer shell process (the closed tab's shell is killed) |
| L2 | Run `sleep 300` in a tab, close the tab | `pgrep -fl "sleep 300"` shows nothing afterward |
| L3 | Start a Claude session, close its tab | The `claude` process is gone (`pgrep -fl claude`) |
| L4 | Quit with ⌘Q with several tabs open | No leftover shell or claude processes from the app |
| L5 | Run `yes` (infinite output), then close the window | **No "Object has been destroyed" error dialog**; app exits/closes cleanly (regression for the earlier crash) |
| L6 | With `yes` running, reload the page (⌘R in dev) | No uncaught-exception dialog; old shell is killed, new one starts |
| L7 | Open and close tabs 20 times quickly | No crash; memory doesn't climb unreasonably (Activity Monitor) |
| L8 | Press ⌘R in dev mode | Tabs reload and restore from the saved file; no duplicate shells for the same tab |

## 8. Keyboard and input

| ID | Steps | Expected |
|---|---|---|
| K1 | Arrow keys / history (↑) in a shell | Works |
| K2 | Tab completion in a shell | Works |
| K3 | ⌘C / ⌘V in the terminal | Copy selection / paste works |
| K4 | Select text with the mouse | Selection highlights; copy works |
| K5 | Ctrl+D on an empty prompt | Shell exits and the tab closes |
| K6 | In the dialog press Tab | Moves Name → Directory → Browse → Cancel → Start |
| K7 | In the dialog press Enter in the Directory field | Submits (does not open Browse) |
| K8 | In Claude, use Shift+Enter, `/` commands, Esc | Behave the same as in Terminal.app |
| K9 | Switch tabs, then immediately type | Keystrokes go to the newly active terminal |

## 9. Edge cases and error handling

| ID | Steps | Expected |
|---|---|---|
| E1 | Temporarily make `claude` unavailable (`PATH=/usr/bin:/bin npm run dev`), start a Claude session | Shell shows `command not found: claude`; tab remains usable |
| E2 | Start a Claude session while logged out | Claude's login flow appears in the terminal; app unaffected |
| E3 | Use a directory with spaces and quotes in its name, e.g. `~/My "Projects"` | Shell starts in it; Claude launch works |
| E4 | Use a directory with unicode characters | Works |
| E5 | Network offline, start a Claude session | Claude shows its own error; app unaffected |
| E6 | Run the app with `$SHELL` unset (`env -u SHELL npm run dev`) | Falls back to `/bin/zsh` and works |
| E7 | Open DevTools (⌥⌘I) during a session | No errors in the Console beyond known warnings |
| E8 | Click `+` 50 times fast | App stays responsive |

## 9b. Status detection (Claude hooks)

Requires `claude` logged in. Use a **new directory**, or one you've already trusted: Claude's first-run "Is this a project you trust?" dialog defaults to **No, exit**, so press ↓ then Enter.

| ID | Steps | Expected |
|---|---|---|
| H1 | Start a Claude session and look at its tab | Grey dot (idle). Shell tabs show no dot |
| H2 | Hover the dot | Tooltip says "Idle" |
| H3 | Send a prompt that takes a few seconds | Dot turns orange and pulses (Working) |
| H4 | Wait for the reply to finish | Dot turns green (Done: your turn) |
| H5 | Send a new prompt | Dot goes back to Working |
| H6 | Start Claude in default permission mode (`/permissions` or Shift+Tab until "manual mode") and ask: "create a file named x.txt containing hi" | Dot turns **yellow with a pulsing ring** (Needs your input) within ~1 second of the dialog appearing, not ~6 |
| H7 | Approve the dialog | Dot returns to Working, then Done |
| H8 | Ask for another edit and choose **No** | Dot returns to Working while Claude reacts, then Done |
| H9 | Run two Claude tabs; trigger a permission prompt in tab B while viewing tab A | Only B's dot turns yellow; A's is unchanged |
| H10 | Exit Claude with `/exit` | Dot returns to grey (Idle) |
| H11 | Close a Claude tab, reopen the app | Restored Claude tab starts grey, then follows its real status once it runs |
| H12 | Run `ls ~/Library/Application\ Support/ai-native-terminal/hooks` while a Claude tab is open | One `<tab-id>.json` per Claude tab, mode `-rw-------` |
| H13 | Close that tab, then quit the app | Its file is gone; the `hooks` directory is removed on quit |
| H14 | Force-quit (`pkill -9`) with a Claude tab open, relaunch | Leftover files are cleared at startup |
| H15 | Check Claude still behaves normally with the hooks on (permission dialogs wait for you, nothing auto-approves) | Behavior identical to running `claude` in Terminal.app |
| H16 | `curl -i -X POST http://127.0.0.1:<port>/hook/<tab-id> -d '{"hook_event_name":"Stop"}'` without the token (port and id from the settings file) | `401`; the dot does not change |
| H17 | Same request with the wrong tab id | `404` |
| H18 | Turn off wifi, send a prompt | Status still tracks (hooks are local); Claude shows its own network error |
| H19 | Resume a session (restart the app on a Claude tab with a transcript) | Hooks are attached to the resumed session (send a prompt: dot goes Working → Done) |

## 9c. Alerts: sound, notifications, emotes

Needs a Claude tab (see 9b). Use **🔔 → Test in 4s** to trigger an alert without waiting on Claude. macOS may ask for notification permission the first time: allow it for "Electron" in dev.

| ID | Steps | Expected |
|---|---|---|
| A1 | Click 🔔 | Menu with Sound, Notifications (when away), Floating emotes (when watching), and two test buttons. Esc or a click outside closes it |
| A2 | Watching a Claude tab: 🔔 → **Test now** | A soft two-note chime plays and ❓❗❓ float up from the bottom-right and fade out in ~2 s. No OS notification |
| A3 | Wait for a real Claude reply to finish while watching that tab | Soft chime plus ✅✨✅ floating up |
| A4 | Trigger a real permission prompt while watching | Soft chime plus ❓ emotes at the same moment the dialog appears |
| A5 | 🔔 → **Test in 4s**, then switch to another tab | Louder chime and an OS notification "<name> needs your input". The tab gets a yellow underline. **No emote** |
| A6 | Same, but switch to a different app instead | Same as A5; on macOS the Dock icon bounces once (waiting only) |
| A7 | Click the OS notification | App comes to the front and switches to that tab; the underline clears |
| A8 | Let a background tab get an alert, then click that tab | Underline clears |
| A9 | Let a background tab get an alert, then click back into the window while that tab is still active | Underline clears |
| A10 | Real Claude reply finishes while you're on another tab | Chime, notification "<name> finished", underline |
| A11 | Untick **Sound**, run a test | Visuals still appear; silent |
| A12 | Untick **Floating emotes**, run test now | Chime only |
| A13 | Untick **Notifications**, run test in 4s elsewhere | Chime and underline, no OS notification |
| A14 | Untick all three | Bell shows 🔕; background alerts still underline the tab |
| A15 | Relaunch after changing settings | Settings are remembered |
| A16 | Run Test now twice within 1.5 s | Only one alert fires (duplicates suppressed) |
| A17 | Shell tabs: nothing ever alerts for them | No dot, chime, or emote |
| A18 | Two Claude tabs: trigger tab B while watching tab A | B gets the notification and underline; A shows no emote |
| A19 | macOS System Settings → Reduce Motion on | Emotes fade in place instead of floating |
| A20 | Click through Focus / Do Not Disturb | OS notification is suppressed by the OS; chime and underline still happen |
| A21 | Switch tabs while emotes are floating | They disappear with the old tab, with no errors |
| A22 | Alerts when the notification's tab was closed before you click it | Click focuses the app; nothing breaks |

## 10. Security checks

| ID | Steps | Expected |
|---|---|---|
| X1 | In DevTools Console run `typeof require`, `typeof process` | `undefined` (no Node access in the renderer) |
| X2 | In DevTools run `Object.keys(window.api)` | Exactly: spawn, listSessions, saveSession, removeSession, pickDirectory, write, resize, kill, onStatus, notify, onActivateTab, onData, onExit (13 keys). Update this row whenever `src/preload/index.ts` changes |
| X3 | In DevTools run `window.api.spawn({id:'x',cols:80,rows:24,claude:{sessionId:'; touch /tmp/x',name:'a'}})` | Terminal shows `[could not start Claude: Invalid Claude session id...]`; **`/tmp/x` must not exist**; no Claude command is sent |
| X4 | Paste a link into a terminal and cmd-click, or run `window.open('https://example.com')` in DevTools | Opens in the default browser, not inside the app |
| X5 | Check the page's Content-Security-Policy (DevTools → Elements → `<head>`) | `default-src 'self'` is present |
| X6 | In DevTools run `window.api.notify(1, null, {}, 'x')` and `window.api.notify('t', 'x'.repeat(100000), 'y'.repeat(100000), false)` | No crash and no error dialog; the second shows a notification with a truncated title and body (title ≤ 120 chars, body ≤ 240) |
| X7 | While a Claude tab is open: `ls -l ~/Library/Application\ Support/ai-native-terminal/hooks` | Directory is `drwx------`, files are `-rw-------` (the token must not be readable by other users) |
| X8 | `lsof -nP -iTCP -sTCP:LISTEN \| grep -i electron` | The hook server listens on `127.0.0.1` only, never `*` or a LAN address |
| X9 | In DevTools run `localStorage.setItem('ant.alertPrefs', '{garbage')` and reload | App starts with default alert settings (all on); no error |

## 11. Build and packaging

| ID | Steps | Expected |
|---|---|---|
| B1 | `npm run lint && npm run typecheck && npm test && npm run build` | All succeed with no errors |
| B2 | `npm run build && npx electron .` | The built (non-dev) app runs and works like dev mode |
| B3 | Fresh clone: `git clone` + `npm ci` + `npm run dev` | Works with no manual steps (tests the `postinstall` fixes for node-pty and Electron) |
| B4 | After B3, open a tab | A shell starts (no `posix_spawnp failed`) |
| B5 | Push to GitHub, open the Actions tab | CI passes on Ubuntu and macOS |

## 12. Accessibility and appearance

| ID | Steps | Expected |
|---|---|---|
| A1 | Tab through the UI with the keyboard | Buttons are reachable; focus visible |
| A2 | Hover × and `+` buttons | Hover color changes; `aria-label`s present (inspect in DevTools) |
| A3 | Check contrast of inactive tab text on the bar | Readable |
| A4 | Increase system text size / Display zoom | Layout holds |
| A5 | Light mode vs dark mode in macOS | App stays dark; no unreadable elements |

## Known limitations (expected failures, not bugs)

- Renaming a tab doesn't rename the session inside Claude Code.
- Closing a tab removes it from the saved workspace (the Claude transcript remains on disk).
- Command quoting targets zsh/bash; Windows PowerShell isn't supported yet.
- Alert sounds are synthesized chimes (no custom sound or emote packs yet), and the emote set is fixed.
- Claude Code's `SessionStart` hook isn't delivered to HTTP hooks (verified on 2.1.346), so a freshly started tab stays grey until its first prompt.
- No dropdown for resuming past sessions and no split panes yet.

## Test run log

| Date | Tester | macOS | Claude Code version | App commit | Passed | Failed | Notes |
|---|---|---|---|---|---|---|---|
| | | | | | | | |
