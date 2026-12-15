# Manual Testing Suite

Covers everything the app does today: workspaces (a tab each, with an emoji), terminals inside them switched from a floating draggable chip, named Claude sessions, live status, alerts across workspaces, rename, and restore. Automated tests (`npm test`) cover the logic modules; this suite covers the UI and the Electron/PTY integration that they can't.

**Run time:** ~30 minutes for the full suite, ~5 minutes for the smoke test (section 1).

## Setup

```bash
npm install
npm run dev
```

Useful commands used below:

| Purpose | Command |
|---|---|
| Saved workspaces file | `cat ~/Library/Application\ Support/ai-native-terminal/workspaces.json` |
| Reset alert settings | DevTools console: `localStorage.removeItem('ant.alertPrefs')`, then reload |
| Reset saved state | quit the app, then `rm ~/Library/Application\ Support/ai-native-terminal/{workspaces,sessions}.json` (both: `sessions.json` is the legacy format and would be re-adopted) |
| Reset switcher position | DevTools console: `localStorage.removeItem('ant.switcherY')`, then reload |
| Test without touching your real data | `npx electron . --user-data-dir=/tmp/ant-test` |
| List Claude transcripts | `ls ~/.claude/projects/*/*.jsonl` |
| List running processes from the app | `pgrep -fl "claude\|zsh"` |

**Terminology.** A **workspace** is one tab in the top bar (emoji + name + terminal count). A **terminal** is one shell or Claude session inside a workspace. The **chip** is the small emoji button on the right edge; hovering it expands a column of **squares**, one per terminal in the current workspace.

**Older sections:** cases written before workspaces existed say "tab" for a terminal. Read that as a terminal (a square in the switcher), and "new tab" as adding one with the `$` square.

**Reset saved state before each section marked ⟲.** Mark each case Pass / Fail / Blocked and note the date and macOS version at the bottom.

---

## 1. Smoke test (run first)

| ID | Steps | Expected |
|---|---|---|
| S1 | ⟲ Reset state, run `npm run dev` | Window opens, dark theme, one workspace tab (emoji + "Workspace 1" + count 1), one shell terminal, and a small emoji chip on the right edge |
| S2 | Type `echo hello` + Enter | `hello` printed, cursor returns to a prompt |
| S3 | Hover the chip, click the `$` square at the bottom of the column | A second terminal "Shell 2" is added and shown; the workspace count becomes 2 |
| S4 | Click ✦ New Claude session → Start (defaults) | A third terminal "Claude" in the same workspace (✦); Claude Code starts in it |
| S5 | Quit the app (⌘Q), relaunch | The workspace returns with all three terminals |

If S1–S5 fail, stop and fix before continuing.

## 2. Shell terminals

⟲ Reset state.

| ID | Steps | Expected |
|---|---|---|
| T1 | Launch the app | Exactly one terminal (in one workspace); shell starts in your home directory (`pwd`) |
| T2 | Use the switcher's `$` square three times | Terminals are named Shell 2, 3, 4; each new one is shown |
| T3 | In tab A run `cd /tmp`, switch to tab B, run `pwd` | Tab B is still in home: shells are independent |
| T4 | Run `sleep 60` in tab A, switch away and back | Output and the running command are preserved; typing still works after it finishes |
| T5 | Run `seq 1 2000` | Output scrolls; scrollback works with trackpad/mouse wheel |
| T6 | Run `vim` (or `top`), then quit it | Full-screen app renders correctly and restores the screen on exit |
| T7 | Run `exit` (or Ctrl+D) in a tab | The tab closes automatically; other tabs are unaffected; no crash dialog |
| T7b | Run `false`, then `exit` (exit code 1) | The tab stays open and shows `[process exited with code 1]` |
| T7c | Close the only terminal in a workspace with `exit` | A fresh "Shell 1" appears in that workspace (it is never empty) |
| T8 | Hover the chip and click × on a middle square's label | Terminal closes; the previous square becomes active; the others are unaffected |
| T9 | Close every terminal in a workspace one by one | When the last closes, a fresh "Shell 1" appears in that workspace (never empty) |
| T10 | Type unicode and emoji (`echo héllo 你好 🎉`) | Characters render correctly |
| T11 | Paste multi-line text into the prompt | Pasted as typed; no stray characters |
| T12 | Press Ctrl+C during `sleep 60` | Command interrupted |
| T13 | Run `echo $TERM` | `xterm-256color` |
| T14 | Run `ls --color=auto` or `ls -G` | Colors render |
| T15 | Launch with `npm run dev` and open a new tab, or relaunch | The terminal shows only a fresh prompt: **no `[process exited]` line above it** (regression: dev-mode double mount leaked a dead shell's exit event) |
| T16 | Click a different workspace tab, or a different square in the switcher | Cursor is in that terminal immediately; typing works with no extra click |
| T17 | Add a terminal with the `$` square, or finish the New Claude session dialog | Cursor is in the new terminal; typing works immediately |
| T18 | Click the workspace tab or square you're already on | Cursor returns to the terminal |
| T19 | Close a terminal or workspace, cancel the dialog (Esc), or finish a rename | Cursor ends up in the visible terminal each time |
| T20 | Double-click a workspace tab or a square to rename | Rename input keeps focus (the terminal must not steal it) |
| T21 | Click `+` three times, quit, relaunch, click `+` again | Names are Shell 2, 3, 4, then Shell 5: unique, never a repeated "Shell 1" |
| T22 | Fresh state (⟲), launch in dev mode, quit, relaunch | Exactly one workspace with one terminal both times (no duplicate initial shell saved) |

## 2b. Workspaces

⟲ Reset state.

| ID | Steps | Expected |
|---|---|---|
| W1 | Launch | One workspace tab: an emoji, "Workspace 1", a count badge `1`, and a × |
| W2 | Click `+` in the top bar | "Workspace 2" appears, becomes active, has a **different emoji** from Workspace 1 and its own fresh shell |
| W3 | Click between workspace tabs | The visible terminal changes; each workspace remembers its own active terminal |
| W4 | In Workspace 1 run `sleep 120`, switch to Workspace 2, wait, switch back | The command is still running (shells survive switching); scrollback intact |
| W5 | Double-click a workspace tab name, type a name, press Enter | Renamed. Esc cancels; blank is rejected; clicking elsewhere commits |
| W6 | Click the emoji on a tab | A picker opens with 12 emoji and a text box; the current one is outlined |
| W7 | Pick an emoji | The tab, the chip, and future alerts use it |
| W8 | Type or paste `🔥🔥🔥` into the picker box and press Enter | Only the first emoji (🔥) is used |
| W9 | Paste a multi-part emoji such as 🧑‍💻 or 👨‍👩‍👧 | It stays intact (not split into pieces) |
| W10 | Press Esc or click outside the picker | It closes with no change |
| W11 | Create 13+ workspaces | Emoji repeat only after all 12 palette emoji are used; nothing breaks |
| W12 | Close a workspace with only shells (×) | It closes immediately; its shells are killed (`pgrep -fl zsh`) |
| W13 | Close a workspace containing a Claude terminal | A confirmation appears. Cancel keeps everything; OK closes it and ends the Claude process; the transcript remains in `~/.claude/projects` |
| W14 | Close the only workspace | A fresh "Workspace 1" with one shell appears (never empty) |
| W15 | Close the active workspace | The previous neighbour becomes active (or the next, if it was first) |
| W16 | Click **✦ New Claude session** while in Workspace 2 | The new terminal is added to Workspace 2, not Workspace 1 |
| W17 | Workspace with Claude terminals | Its tab shows one status dot: needs-input beats working beats done beats idle |
| W18 | Workspace with only shells | No status dot |
| W19 | Very long workspace name (80+ chars) | Tab truncates cleanly; layout holds |
| W20 | 10+ workspaces | Tab bar stays usable (note any overflow behaviour) |
| W21 | Click a workspace's emoji | The picker shows emoji, a row of 8 colour swatches (plus a dashed "no colour"), and the custom-emoji box |
| W22 | Pick a colour | Picker closes; that tab's whole background is tinted (stronger when selected); other tabs are unchanged |
| W23 | Pick "no colour" | The tab returns to the default look |
| W24 | Colour two tabs differently, quit and relaunch | Both colours are restored |
| W25 | Colour a tab, then trigger an alert in it | The yellow alert underline and bubble still show on the coloured tab |
| W26 | Create 10+ workspaces, one with a very long name | Every tab stays on one line; the long name ends in "…" (hover shows the full name); the bar does not grow taller |
| W27 | Same, look at the right side of the bar | `+`, "New Claude session" and the bell stay visible and are never pushed off-screen |
| W28 | Scroll the tab strip: mouse wheel, then trackpad swipe sideways | Tabs scroll horizontally; a soft fade shows on the side that has more tabs |
| W29 | Create a new workspace or select one that is off-screen | The strip scrolls so the open tab is fully visible |
| W30 | Open the emoji/colour picker on a tab, including one near the right edge of the strip | It appears below the tab, fully visible and inside the window (not cut off by the strip) |
| W31 | Narrow the window | The strip shrinks and scrolls; the buttons on the right stay visible |
| W32 | Press and drag a workspace tab sideways | It lifts out: a floating copy follows the pointer (always inside the window), its old spot becomes a dashed slot, and the other tabs slide aside to make room |
| W33 | Release between two tabs, or on the outer part of a tab | The workspace moves there; the open workspace stays open; terminals are untouched |
| W34 | Release with the pointer below the tab bar, or press Esc mid-drag | Nothing changes; ghost and slot disappear |
| W35 | Drag one workspace over the **middle** of another tab | The target tab highlights, the floating copy shrinks, and the other tabs stop shuffling |
| W36 | Drop there (merge) | The dragged workspace disappears; all its terminals are appended to the target in order, with scrollback and running processes intact; target keeps its name, emoji and colour |
| W37 | Merge the **open** workspace into another | The view moves to the target and the terminal you were looking at is still the open one |
| W38 | Merge a workspace that is **not** open into the open one | You stay where you are and keep the same open terminal |
| W39 | Drop right after dragging, and double-click quickly | Rename does not open; the tab is not selected by the drag |
| W40 | With many workspaces, hold a dragged tab near the left or right end of the strip | The strip scrolls toward that end; you can drop at the very end |
| W41 | Drag a workspace, then restart the app | The new order (or the merge) is restored |

## 2c. Floating terminal switcher

⟲ Reset state; add a few terminals to the workspace first.

| ID | Steps | Expected |
|---|---|---|
| F1 | Look at the right edge with the mouse elsewhere | Only a small, slightly faded chip showing the workspace emoji |
| F2 | Hover the chip | A column of small squares expands, one per terminal, plus `$` and `✦` add squares at the bottom |
| F3 | Move the pointer from the chip down into the column | It stays open (no flicker or gap) |
| F4 | Move the pointer away | The column collapses |
| F5 | Hover one square | Its full title slides out to the left with a × |
| F6 | Check square text | Initials of the title ("API server" → `AS`, "Shell 1" → `S1`, one word → first two letters) |
| F7 | Click a square | That terminal is shown and keyboard focus moves into it immediately; the square is outlined |
| F8 | Double-click a square (or its title) | Inline rename input appears with the text selected; Enter commits, Esc cancels, blank is rejected |
| F9 | Rename, then check the square text | The initials update |
| F10 | Click × on a square's title | That terminal closes |
| F11 | Click the `$` square | New shell in **this** workspace, shown immediately |
| F12 | Click the `✦` square | The New Claude session dialog opens; the result lands in this workspace |
| F13 | Drag the chip up and down | It follows the pointer, only vertically, staying on the right edge; the column is hidden while dragging |
| F14 | Drag past the top and bottom | It stops with a small margin; it never leaves the window |
| F15 | Release after dragging | The column does **not** pin open; the position is remembered after relaunch |
| F16 | Plain click on the chip (no drag) | The column pins open and stays after you move away |
| F17 | With it pinned: press Esc, or click elsewhere | It closes |
| F18 | Drag the chip near the bottom and hover it | The column opens **upward** and stays fully inside the window |
| F19 | Shrink the window height a lot | The chip stays inside the window; no overlap with the tab bar |
| F20 | Tab to the chip with the keyboard | Column opens on focus; squares are reachable and activate with Enter/Space |
| F21 | Switch workspaces | The chip's emoji and the squares change to that workspace's terminals |
| F22 | Switcher over busy terminal output at the far right | Chip doesn't make text unreadable; you can drag it out of the way |
| F23 | Workspace with 30+ terminals | The column stops at the window edge (never taller than the room available), scrolls with the mouse wheel or trackpad, shows a thin scrollbar, and the page behind does not scroll |
| F24 | Reduce Motion enabled | Bubble bounce and label slide-out animations are disabled |
| F25 | Hover a square | Its name tag shows a small circle (dashed if no colour) between the title and × |
| F26 | Click the circle | A row of 8 colours plus "no colour" opens next to it; the column and name tag stay open even if you move the pointer away |
| F27 | Pick a colour | Popover closes; that square is tinted with a coloured border; the open terminal does not change |
| F28 | Reopen the popover | The current colour is marked; "no colour" clears it; Esc or clicking outside closes it without changes |
| F29 | Colour a terminal, then drag it to another workspace, and relaunch the app | The colour stays on that terminal throughout |
| F30 | Colour a terminal | Its initials on the square and its title on the hover name tag are lightly tinted in that colour |

## 2d. Cross-workspace alerts (G1–G10)

Needs two workspaces, each with a Claude terminal (or use hooks via `curl` as in H16). Watch which emoji appears.

| ID | Steps | Expected |
|---|---|---|
| G1 | Watch Workspace 1; make the Claude terminal in Workspace 2 ask for permission | Chime, OS notification, and a burst of emotes: Workspace 2's emoji, ❓, Workspace 2's emoji |
| G2 | After X-A, look at the tab bar | Workspace 2's tab has a ❓ bubble and a yellow underline; Workspace 1's has none |
| G3 | Open Workspace 2 (don't click the square yet) | The Claude square shows the ❓ bubble and a waiting dot; the chip also shows the bubble if the terminal is not the active one |
| G4 | Click that square | Bubbles clear everywhere |
| G5 | A terminal in Workspace 2 finishes while you watch Workspace 1 | Same channels with ✅ and the workspace emoji; bubble is ✅ |
| G6 | Alerts from two workspaces at once | Both bursts show with their own emoji; tabs show separate bubbles |
| G7 | Click the OS notification while in another workspace | App jumps to that workspace and terminal |
| G8 | Notification text | Reads "<emoji> <workspace name> · <terminal name> needs your input" |
| G9 | Rename the workspace and terminal, trigger again | New names and emoji used |
| G10 | Mute everything in 🔔 | Bubbles still appear (silent); no chime, emote, or notification |
| G11 | Colour a terminal, then make a different terminal the open one and let the coloured Claude terminal finish | The emote burst (workspace emoji, ✅, workspace emoji) floats up with a soft ring and glow in that terminal's colour |
| G12 | Clear the terminal's colour but colour its workspace tab, repeat | The glow uses the workspace tab's colour |
| G13 | Clear both colours, repeat | Emotes are plain, with no ring or glow |

## 2e. Scrolling, reordering, and moving between workspaces

⟲ Reset state. Create ~30 terminals with the `$` square (hold it down / click repeatedly). Try each by hand: the mouse feel is not covered by automated tests.

| ID | Steps | Expected |
|---|---|---|
| D1 | Hover the chip with 30 terminals | The column is capped to the room on screen; its bottom edge never passes the window's bottom edge, nor does it cover the tab bar |
| D2 | Scroll the column with the wheel/trackpad | It scrolls smoothly; scrolling past the end does not scroll the page or terminal behind |
| D3 | Shrink the window height a lot, hover again | The column re-caps to fit; still scrollable; chip stays inside |
| D4 | Add a terminal while scrolled to the top | The new (active) terminal's square is scrolled into view when the column opens |
| D5 | Click a square far down the list | It becomes active; reopening later shows it in view |
| D6 | Press and hold a square, move 5+ px | The square lifts out of the list: a floating icon (initials only, no text overlay) is centred on the pointer and never leaves the window, even at the corners; its old spot becomes a dashed slot; labels stop sliding out |
| D7 | Drag within the column | The other squares slide smoothly aside to open the dashed slot where it will land, like moving an app icon on a phone |
| D8 | Hover over its own slot | The dashed slot stays at its original place and nothing shifts (dropping there is a no-op) |
| D9 | Drop a square above the first row | It becomes first; all others keep their relative order |
| D10 | Drop between two rows, moving down and moving up | Lands exactly in the dashed slot shown before release |
| D11 | Drop below the last row | It moves to the end |
| D12 | Hold a square within ~36 px of the top or bottom of the column | The column auto-scrolls (faster the closer to the edge); stops when you move away |
| D13e | With enough terminals that the column scrolls, hover the chip | The chip sits directly above the squares (same centre line), with or without a scrollbar |
| D13d | Close and reopen the column (hover away and back) while a Claude status changes | Rows appear in place; they do not sweep down from the top |
| D13b | Drag a square within the column and release (also try a quick double-click right after) | The rename input does **not** open and titles stay collapsed until you move the pointer ~8px; a deliberate double-click later still renames |
| D13c | With 20+ terminals scrolled to the top, drag a square away and back over the column | The column does not jump to the open terminal; the drop lands where you release |
| D13 | Press Esc mid-drag, then release | Cancelled: order unchanged, ghost gone |
| D14 | Release outside the column and outside any workspace tab | Nothing changes |
| D15 | Drag a non-active square and drop it | The open terminal does not change (a drag is not a click) |
| D16 | Quick click without moving | Selects as before (not treated as a drag) |
| D17 | Drag a terminal that is running a command / full of output | After the drop its output, scrollback and running command are intact (it is the same shell) |
| D18 | With two workspaces, drag a square over the **other** workspace's tab | The tab gets an orange outline and the floating icon shrinks slightly; the list does not reshuffle |
| D19 | Hover the **current** workspace's own tab while dragging | No highlight (you can't move to where it already is) |
| D20 | Drop on the other tab | The terminal leaves this workspace and is **appended to the end** of the other; its count changes (−1 / +1) |
| D21 | After D20, look at the destination workspace | The moved terminal is last, is the open one, and shows its output |
| D22 | After D20, check the current workspace | The view **switches** to the destination workspace right away, with the moved terminal open there (check the source separately: a neighbour is shown if the moved one was open) |
| D23 | Move a Claude terminal across | It keeps running with its status dot; later alerts use the **new** workspace's emoji and name |
| D24 | Move a workspace's only terminal out | The source workspace gets a fresh "Shell 1" (never empty) |
| D25 | Move several terminals into the same workspace | They append in the order moved |
| D26 | Move a terminal, quit, relaunch | Order and membership are restored |
| D27 | Focus a square with the keyboard, press Alt+↑ / Alt+↓ | It moves one place up / down and keeps focus |
| D28 | Alt+↑ on the first / Alt+↓ on the last | No change, no error |
| D29 | Rename a terminal by double-click right after dragging | Works (the drag didn't leave a stuck state) |
| D30 | Drag while an alert bubble is showing on a square | Bubble moves with the square; alert still clears when visited |
| D31 | Start dragging, then switch apps (⌘Tab) and come back | No stuck ghost or `dnd-active` cursor; a new press works |
| D32 | Run `pgrep -fl zsh` before and after moving a terminal | Same number of shells (nothing was killed or respawned), except D24 which adds one |

## 3. Resize and layout

| ID | Steps | Expected |
|---|---|---|
| R1 | Drag the window smaller and larger | Terminal reflows to fill the window; no clipped or blank area |
| R2 | In a tab run `tput cols; tput lines`, resize, run again | Values change to match the new size |
| R3 | Resize while a *background* tab is open, then switch to it | That tab is correctly sized on switch (no tiny/cut-off terminal) |
| R4 | Run `vim`, resize the window | Vim redraws to the new size |
| R5 | Maximize and enter full screen (green button) | Layout stays intact |
| R6 | Drag the window by the empty tab-bar area | Window moves; clicking a workspace tab, emoji, or button does **not** drag |
| R7 | (macOS) Check the traffic-light buttons | They don't overlap the first workspace tab |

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
| N1 | Double-click a square (or its title in the switcher) | Name becomes an input with the text selected |
| N2 | Type a new name, press Enter | The square's title and initials update |
| N3 | Double-click, type a name, click elsewhere | Rename is saved (commit on blur) |
| N4 | Double-click, type a name, press Esc | Original name is kept |
| N5 | Double-click, clear the field, press Enter | Original name is kept (blank rejected) |
| N6 | Rename to the same name | No change, no error |
| N7 | Rename to only spaces | Original name is kept |
| N8 | Click inside the rename input | Nothing switches and the input keeps focus |
| N9 | Rename while the terminal is running a command | Terminal is **not** restarted or cleared (output and process preserved) |
| N10 | Rename a terminal, then check `workspaces.json` | New name is saved |
| N11 | Rename a Claude terminal, quit, relaunch | New name persists |
| N12 | Rename a Claude tab, then resume it | Tab shows the new name. Note whether Claude's own `/resume` list still shows the *original* name (known limitation: only the tab name changes) |
| N13 | Start rename and click × on the same terminal's label | Terminal closes cleanly; no error |

## 6. Persistence and restore

⟲ Reset state.

| ID | Steps | Expected |
|---|---|---|
| P1 | Create: 1 shell, Claude session "A" (send a prompt), Claude session "B" (no prompt) in one workspace, plus a second workspace with an emoji and a rename. Quit with ⌘Q, relaunch | Both workspaces return with the same names, emoji, terminals and order; the active workspace and each workspace's active terminal are restored |
| P2 | After P1, check "A" | Terminal runs `claude --resume <uuid>` and the previous conversation is restored |
| P3 | After P1, check "B" (never prompted) | Starts a fresh session with `--session-id` (no "No conversation found" error) |
| P4 | Close a terminal or a whole workspace, quit, relaunch | It does **not** return |
| P5 | Rename a tab, quit, relaunch | Renamed name is kept |
| P6 | Check `workspaces.json` after each action | Valid JSON `{workspaces, activeWorkspaceId}`; matches what is on screen |
| P7 | Close the window with the red button (not ⌘Q), reopen from the Dock | Tabs return (macOS keeps the app alive) |
| P8 | Force-quit during activity (`pkill -9 -f ai-native-terminal/node_modules/electron`), relaunch | App starts; `workspaces.json` is valid JSON (no half-written file); no `workspaces.json.tmp` left over |
| P9 | Quit, corrupt the file: `echo '{ not json' > ~/Library/Application\ Support/ai-native-terminal/workspaces.json`, relaunch | App starts with one fresh workspace and shell; no crash (a leftover legacy `sessions.json` may be adopted instead: see M3) |
| P10 | Quit, replace the file with `{"workspaces":[null,{"id":1}]}`, relaunch | Same as P9: bad entries ignored, fresh workspace created |
| P11 | Quit, delete `workspaces.json` (and `sessions.json`), relaunch | One fresh workspace with one shell |
| P12 | Save a Claude tab with cwd `/tmp/gone` (create the dir first, then delete it after quitting), relaunch | Tab opens in your home directory instead of failing |
| P13 | Quit, delete the Claude transcript for session "A" from `~/.claude/projects/`, relaunch | "A" starts a new session with `--session-id` instead of a resume error |
| P14 | Open ~10 terminals across 3 workspaces, quit, relaunch | All restore and start shells (watch for slow startup) |

## 6b. Migration from the old flat tabs

Back up first: `cp ~/Library/Application\ Support/ai-native-terminal/sessions.json /tmp/`. Use an isolated profile if you have live sessions.

| ID | Steps | Expected |
|---|---|---|
| M1 | Start with a `sessions.json` of several tabs and **no** `workspaces.json`; launch | One workspace "Workspace 1" containing all of them, in order, with their names and kinds |
| M2 | Check `sessions.json` afterwards | Unchanged (never modified or deleted) |
| M3 | Launch again after M1 | Uses `workspaces.json`; changes to `sessions.json` are ignored |
| M4 | Legacy Claude tabs | Resume with `claude --resume <uuid>` as before |
| M5 | Legacy file containing garbage | Ignored; one fresh workspace |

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
| K9 | Switch workspaces or terminals, then immediately type | Keystrokes go to the newly shown terminal |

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
| A2 | Watching a Claude terminal: 🔔 → **Test now** | A soft two-note chime plays and a burst floats up from the bottom-right and fades in ~2 s: the workspace's emoji, ❓, the workspace's emoji. No OS notification |
| A3 | Wait for a real Claude reply to finish while watching that terminal | Soft chime plus the workspace's emoji, ✅, the workspace's emoji floating up |
| A4 | Trigger a real permission prompt while watching | Soft chime plus the ❓ burst at the same moment the dialog appears |
| A5 | 🔔 → **Test in 4s**, then switch to a different **workspace** (or terminal) | Louder chime, an OS notification "<emoji> <workspace> · <name> needs your input", floating emotes, a bubble on that terminal's square and an underline + bubble on its workspace tab |
| A6 | Same, but switch to a different app instead | Same as A5; on macOS the Dock icon bounces once (waiting only) |
| A7 | Click the OS notification | App comes forward and shows that terminal, switching workspace if needed; bubbles clear |
| A8 | Let a terminal in another workspace get an alert, then click its workspace tab and then its square | Workspace-tab bubble stays until you view that terminal; clicking its square clears both |
| A9 | Let a background terminal get an alert, then click back into the window while that terminal is still active | Bubble clears |
| A10 | Real Claude reply finishes while you're on another workspace or terminal | Chime, notification "<emoji> <workspace> · <name> finished", emotes, and bubbles |
| A11 | Untick **Sound**, run a test | Visuals still appear; silent |
| A12 | Untick **Floating emotes**, run test now | Chime only |
| A13 | Untick **Notifications**, run test in 4s elsewhere | Chime and underline, no OS notification |
| A14 | Untick all three | Bell shows 🔕; background alerts still show bubbles |
| A15 | Relaunch after changing settings | Settings are remembered |
| A16 | Run Test now twice within 1.5 s | Only one alert fires (duplicates suppressed) |
| A17 | Shell terminals: nothing ever alerts for them | No dot, chime, emote, or bubble |
| A18 | Two Claude terminals in different workspaces: trigger B while watching A | You get the chime, the OS notification and emotes bracketed by **B's workspace emoji**; B's tab and square show bubbles; A is unaffected |
| A19 | macOS System Settings → Reduce Motion on | Emotes fade in place instead of floating |
| A20 | Click through Focus / Do Not Disturb | OS notification is suppressed by the OS; chime and underline still happen |
| A21 | Switch workspaces or terminals while emotes are floating | Emotes keep floating (they belong to the window, not a terminal); no errors |
| A22 | Alert for a terminal that was closed before you click its notification | Click focuses the app; nothing breaks |

## 10. Security checks

| ID | Steps | Expected |
|---|---|---|
| X1 | In DevTools Console run `typeof require`, `typeof process` | `undefined` (no Node access in the renderer) |
| X2 | In DevTools run `Object.keys(window.api)` | Exactly: spawn, loadWorkspaces, saveWorkspaces, pickDirectory, write, resize, kill, onStatus, notify, onActivateTab, onData, onExit (12 keys). Update this row whenever `src/preload/index.ts` changes |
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
- Workspace tabs can't be reordered by dragging yet, and there are no keyboard shortcuts for switching workspaces or terminals. Moving a terminal across workspaces by keyboard isn't supported (reordering within one is: Alt+↑/↓).
- The emoji palette has 12 entries (any emoji can be typed in); emoji repeat once all are used.

## Test run log

| Date | Tester | macOS | Claude Code version | App commit | Passed | Failed | Notes |
|---|---|---|---|---|---|---|---|
| | | | | | | | |
