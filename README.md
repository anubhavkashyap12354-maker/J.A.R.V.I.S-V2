# J.A.R.V.I.S. V2 | Phase 5 browser Mission Control

Mission Control runs local commands and streams scripted conversation from a Node.js backend. Routing is deterministic. Storage uses the SQLite engine included with Node 24. No model, external service or billing is involved.

## Mission Control

Drag the core or focus it and use the arrow keys. Expand it from the panel corner or use minimal mode in the header for conversation alone. Escape restores the workspace. Settings controls the graphics ceiling and motion. Command history restores text for review before submission. Tasks, notes and explicitly saved memories persist locally. Open Archive in the header to manage them.

Start with /help. See [verification and screenshots](docs/progress.md) and [architecture](docs/architecture.md). Native compilation, execution and installer generation remain deferred under Windows Application Control. Use the browser workflow below.

## Launch on Windows

Use Node 24 (tested with 24.20.0) and npm 11. Run npm.cmd ci only for a fresh checkout. From PowerShell:

    Set-Location "C:\Anubhav\J.A.R.V.I.S V2"
    npm.cmd run dev

Open http://127.0.0.1:5173/ with that exact host. Keep ports 5173 and 5175 free. Ctrl+C stops the combined process. For separate debugging, stop combined mode first. Run npm.cmd run dev:api in one terminal, then npm.cmd run dev:web in another. Enter the first terminal's temporary local pairing value in the second terminal. Repeat pairing after an API process restart. Do not share the value.

## Commands

Use the sidebar, type /help or send one command at a time. Replace ID with a positive number from the list.

| Feature | Examples |
|---|---|
| Arithmetic | /calc (8 + 2) * 5, /calc 2^8, What is 15% of 200? |
| Local date, weekday, time and zone | /date, /time, What time is it? |
| Calendar offset | /date +7 days, /date -2, 3 days ago |
| System snapshot | /system, Show system information |
| Tasks | /task add Read chapter, /tasks, complete task 1, /task reopen ID, /task delete ID, /task clear |
| Notes | /note add Blue ocean, /notes, /note get ID, /note search ocean, /note delete ID |
| Scripted demo | Plan my day, Brainstorm ideas, Show capabilities, /error |

Percent divides the preceding value by 100. Use 200 * 1.1 for a 10% increase. Calculations use floating-point numbers, with 160 characters, 64 tokens, 16 nesting levels, absolute exponent up to 100 and nonzero magnitudes from 1e-12 to 1e12. The browser displays CPU utilization after two valid samples. Other metrics are point-in-time readings.

Enter sends, Shift+Enter inserts a line, Stop interrupts streaming. Settings adjusts motion and sidebar visibility. Chat reset, trash and New chat clear the transcript. Historical results are snapshots. Only the newest result has management controls.

**Local storage** is shared across tabs of this backend and survives restarts. Each list holds 20 entries. Task titles are limited to 120 UTF-16 units, notes to 1,000 and search terms to 120. Read a note for its full text. Deletion and bulk clearing require Confirm within 60 seconds. Choose Cancel to keep the data. Earlier snapshots may still be visible until you reset the chat.

## Voice Control Center

Open the waveform icon beside Settings. Choose English (US, India or UK), check recognition availability and select a browser-reported local voice. Preview voice plays a short sample. Adjust speed, pitch or volume, enable reading new replies or mute speech. Automatic reading starts off. Stop speech interrupts playback. Audio may be heard by others.

Test microphone explicitly requests permission, shows the input level and discovers inputs for this session. Click the waveform to cycle its display gain. Stop test releases the stream. Block microphone disables both dictation and testing in the app. Browser site permissions are controlled separately. No wake word, background listening, recording files, remote recognizer or model installer is included.

When local recognition reports ready, start with an empty composer. Click Push to talk, speak, then use Finish dictation or wait for a final result. Cancel recording discards it. Review the editable draft and press Send. Examples include “Calculate seven times eight”, “What time is it?”, “Show system status”, “Add task Read chapter”, “Show my tasks”, “Take a note Blue ocean”, “Remember that I prefer metric units” and “Recall metric”. Deletions still require a separate confirmation. Ordinary conversation is simulated.

If recognition is unavailable, keep typing. The tested Edge profile reported unavailable and Chrome reported downloadable for all three languages. No packs were installed. A microphone test can work independently of recognition. The local voice list depends on the browser and Windows profile.

Voice preferences use SQLite. A selected device ID stays in the tab. Only submitted text enters the existing command, memory and optional history flows. Do not dictate secrets. Run `node scripts/check-voice.mjs` for an isolated simulated check without live microphone input or speaker playback.

## Memory Archive

Use **Archive** in the header to browse the four collections. Search matches text, memory categories and tags. Edit changes the text. Labels takes a category and comma-separated tags separated by a vertical bar. Duplicate memories ignore case and repeated spaces.

| Action | Command |
|---|---|
| Save an explicit memory | `/remember Prefer metric units` |
| Find or list | `/recall metric` or `/memories 2` |
| Read or edit | `/memory get 1` or `/memory edit 1 Use metric units` |
| Label | `/memory label 1 Preferences\|units, distance` |
| Request deletion | `/forget 1` |
| Edit existing records | `/task edit 1 Review drawings` or `/note edit 1 Blue ocean` |
| Request bulk deletion | `/history clear` or `/archive clear` |

**Save simulated chats** starts off. Switch it on to save future simulated exchanges. Use New chat to start a separate conversation. Its first eligible prompt supplies the title. In Conversations choose View conversation, Older or Newer, then Resume chat for the latest ten exchanges. Chat reset and trash clear the visible session. Delete saved conversations separately in Archive. Disabling history keeps existing conversations. History never turns scripted chat into a reasoning system. Tool prompts and tool output are omitted. When history reaches its limit, clear old conversations or disable saving.

**Privacy.** Avoid entering credentials or private details. Common secret patterns are filtered on save, but arbitrary sensitive information cannot be identified reliably. Database, backup and JSON files are unencrypted. Other people with access to the Windows profile may read them.

### Storage and recovery

The default directory is `%LOCALAPPDATA%\JARVIS-V2\data`. Archive displays sizes. **Create backup** validates a consistent SQLite snapshot before replacing `jarvis-backup.sqlite`. **Export JSON** replaces `jarvis-export.json` with a readable copy of the six tables. Move copies to a trusted private location before repeating if you need older versions. Confirmed Clear stored data clears the live database including preferences. Separately remove any backups and exports you no longer need. SQLite may reuse freed pages without reducing the file size.

To recover from a known-good local backup, stop the backend cleanly, preserve the entire existing directory, and copy the backup into a new empty private folder as `archive.sqlite`. Set `$env:JARVIS_DATA_DIR` to that folder's absolute path before starting the backend. Startup verifies schema, integrity and foreign keys. Keep the original until you have verified recovery. JSON is for inspection and portability.

Optional process environment limits before launch are `JARVIS_DB_MIB` (64, range 1–256), `JARVIS_RECORDS` (2000 per collection for memories and messages, maximum 10000, two messages per turn), and `JARVIS_ITEMS` (20 each for tasks and notes, range 1–20). Use one backend per directory. Keep storage outside repositories.

Run `node scripts/check-archive.mjs` with Edge and ports 5174 and 5176 free for the isolated two-process persistence test.

## npm scripts

Run npm.cmd run followed by the script name.

| Script | Purpose |
|---|---|
| typecheck | Check UI, protocol, server and tests |
| lint | ESLint for src, shared and server |
| test | Vitest, Testing Library and real loopback HTTP |
| check:browser | Headless Edge on temporary ports 5174 and 5176, updates screenshots |
| build | Type check, generate dist and compile dist-server modules |
| preview | Static frontend only, no API proxy |
| format | Prettier |

See [architecture](docs/architecture.md) and [checkpoint](docs/progress.md). Native packaging is blocked by Windows Application Control. Research and specialist agents are deferred. Live inference requires separate approval and an eligible provider.


## Native Windows work | Phase 2B

**No installer or native executable has been produced.** Windows Code Integrity event 3077 / OS error 4551 prevented Rust dependency build scripts from running. The browser workflow above remains functional. Keep security protections enabled. Continue native verification in an authorized Windows development environment where the toolchain and its build scripts can run.

Use Windows x64 with Evergreen WebView2, MSVC x64 build tools, Windows SDK 26100, Rust stable MSVC with Cargo, Node 24 with its adjacent LICENSE and npm. After a fresh checkout restore dependencies via npm.cmd ci. The desktop scripts add the default per-user Cargo directory to their own PATH and stage the runtime and compiled backend before starting Tauri. The installed design uses the bundled runtime and standard Windows frame. There is no auto-start or updater.

    npm.cmd run desktop:dev
    npm.cmd run desktop:build
    npm.cmd run check:sidecar

Dev uses built frontend assets without watch. Rebuild after edits. check:sidecar requires staged binaries from a desktop build attempt. It tests Node without Tauri. Once a release build succeeds, the proposed current-user NSIS installer should be under src-tauri/target/release/bundle/nsis/. Verify its actual path and signature first. Unsigned installers may trigger reputation warnings. Follow Windows policy. Do not override a block. On an approved test system, install for the current user, launch from Start, exit through Quit, and remove via Settings > Apps > Installed apps. Confirm the installed files and processes are removed. See docs/progress.md for outstanding test gates.
