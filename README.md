# J.A.R.V.I.S. V2 | Phase 3 browser Mission Control

Mission Control runs local commands and streams scripted conversation from a Node.js backend. Routing is deterministic. No model, external service, database or billing is involved.

## Mission Control

Drag the core or focus it and use the arrow keys. Expand it from the panel corner or use minimal mode in the header for conversation alone. Escape restores the workspace. Settings controls the graphics ceiling and motion. Command history restores text for review before submission. Tasks and notes live in backend memory and reset on restart.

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

**Temporary storage** is shared across tabs of this backend. Tasks and notes survive chat resets and browser reloads. Stopping the backend loses both. Each list holds 20 entries. Task titles are limited to 120 UTF-16 units, notes to 1,000 and search terms to 120. Read a note for its full text. Deletion and bulk clearing require Confirm within 60 seconds. Choose Cancel to keep the data. Earlier snapshots may still be visible until you reset the chat.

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

See [architecture](docs/architecture.md) and [checkpoint](docs/progress.md). Native packaging is blocked by Windows Application Control. Persistent memory, 3D, voice, research and specialist agents are deferred. Live inference requires separate approval and an eligible provider.


## Native Windows work | Phase 2B

**No installer or native executable has been produced.** Windows Code Integrity event 3077 / OS error 4551 prevented Rust dependency build scripts from running. The browser workflow above remains functional. Keep security protections enabled. Continue native verification in an authorized Windows development environment where the toolchain and its build scripts can run.

Use Windows x64 with Evergreen WebView2, MSVC x64 build tools, Windows SDK 26100, Rust stable MSVC with Cargo, Node 24 with its adjacent LICENSE and npm. After a fresh checkout restore dependencies via npm.cmd ci. The desktop scripts add the default per-user Cargo directory to their own PATH and stage the runtime and compiled backend before starting Tauri. The installed design uses the bundled runtime and standard Windows frame. There is no auto-start or updater.

    npm.cmd run desktop:dev
    npm.cmd run desktop:build
    npm.cmd run check:sidecar

Dev uses built frontend assets without watch. Rebuild after edits. check:sidecar requires staged binaries from a desktop build attempt. It tests Node without Tauri. Once a release build succeeds, the proposed current-user NSIS installer should be under src-tauri/target/release/bundle/nsis/. Verify its actual path and signature first. Unsigned installers may trigger reputation warnings. Follow Windows policy. Do not override a block. On an approved test system, install for the current user, launch from Start, exit through Quit, and remove via Settings > Apps > Installed apps. Confirm the installed files and processes are removed. See docs/progress.md for outstanding test gates.
