# Local architecture | Phase 5

## Voice interaction

    Explicit button → local capability gate → microphone track
        ├─ Web Audio analyser → waveform and Three.js sphere
        └─ local recognizer → interim indication → editable draft
    Send → existing command router and confirmation checks
    Completed reply → optional local synthesis → speech events
    Voice preferences → paired archive API → SQLite

The browser provider in src/voice/providers.ts requires both processLocally support and an available response for the selected language with local processing required. Each dictation rechecks capability and sets processLocally before starting. There is no install call or remote fallback. Synthesis explicitly assigns a voice with localService true. This depends on the browser's declarations. See the [Web Speech API specification](https://webaudio.github.io/web-speech-api/).

VoiceSession serializes input and output, rejects stale callbacks and stops on abort, errors, page hiding or a 45-second input timeout. Tracks and audio contexts are released. Final text is normalized and validated before draft insertion. Voice never submits or confirms a command. Auto-reading skips history loads, failures and confirmation prompts and limits output to 1500 characters. The wake-word interface reserves local, visible and explicitly opted-in activation with a disable method. There is no running wake-word service.

The analyser measures time-domain RMS and 32 peak bins from 512 samples. The display samples about every 66 ms with the meter enabled. Reduced motion lowers the refresh rate and removes amplitude-driven scale. The speaking state is driven by utterance callbacks. Its color and motion are symbolic and do not measure speaker amplitude. Voice status remains visible without WebGL.

## Phase 4 archive foundation

    Mission Control → paired Vite proxy → local Node HTTP API
      /api/chat/stream → Orchestrator → allowlisted tools or scripted stream
      /api/archive → validated archive actions → same Executor for mutations to records
      Store → node:sqlite DatabaseSync → per-user archive.sqlite
            → TEMP FTS5 index or parameterized substring search
            → validated SQLite snapshot and JSON export

Only the browser backend opens production storage. Test factories default to isolated in-memory databases. The restart check launches two sequential processes with the same unique temporary data directory. No client-supplied filesystem paths. Host, origin, local header, launch pairing, request size and method checks apply to archive operations. Tool permissions and session-bound single-use confirmation challenges guard deletes. The archive session uses a separate namespace. Stored text is rendered as text and never dispatched as a command. No automatic memory extraction.

## Schema version 2

All six tables include UTC creation and update timestamps. Numeric record IDs use AUTOINCREMENT to avoid reuse. Tables and SQL identifiers come from fixed server choices. Data values are bound parameters.

| Table | Keys and behavior |
|---|---|
| conversations | Client conversation ID, first eligible prompt as title, recent activity index |
| messages | Numeric ID, conversation foreign key with cascading delete, role, text and status, composite conversation and ID index |
| memories | Numeric ID, text, unique normalized text, indexed category and optional tag text |
| tasks | Numeric ID, title text and constrained completion flag |
| notes | Numeric ID and note text |
| preferences | History boolean and validated voice options stored as JSON |

Startup verifies the original v1 schema and transactionally migrates the preferences table to STRICT with typed checks. History opt-in and other tables are preserved. Empty databases start from v1. Startup uses BEGIN IMMEDIATE, verifies user_version, schema definitions, integrity and foreign keys, and rejects incompatible databases. One backend owns the file using exclusive SQLite locking. The API closes the store on server close. Synchronous access serializes operations. Larger exports and snapshots can briefly delay requests. Database page and record limits bound growth. FTS5 lives in memory and uses temporary triggers for updates. Search quotes prefix terms and binds the full expression. Fallback uses bound lower-case substring matching with SQLite's limited Unicode case folding.

Saving chat history is opt-in. A transaction inserts a user message and pending assistant row together. Terminal events finalize the reply, including partial cancelled text. On reopening, pending rows become interrupted. Tool calls and confirmation codes are excluded. Ten exchanges form a page. Selected prior chat is for display and continuation with a scripted provider.

VACUUM INTO writes a separate consistent snapshot. A read-only connection checks its schema, version, foreign keys and integrity before file replacement. JSON export reads the six user tables in one transaction. Each output has one fixed destination. Neither output nor database is encrypted. Safety filters catch common credential patterns only. See README for limits and recovery.

Native packaging remains deferred. The future sidecar must explicitly select production storage after pairing and expose the bounded archive and telemetry actions through approved IPC. Keep the browser API private and avoid running two writers against one directory.

## Earlier architecture decisions

App → useChat → src/chat/client.ts → Vite proxy → server/api.ts → validation → Orchestrator → command router → tool executor or provider registry → scripted demo.

The browser owns temporary conversation history. Each request supplies a random conversation ID, provider ID and oldest-first context of exact prompt/answer pairs. The last answer must be empty. Every value is untrusted, including previous answers. There are no role or system fields. Future adapters must treat history as data. The server holds active abort controllers, temporary records and pending confirmations. No chat persistence or content logging.

The UI retains ten turns including the current prompt. It drops the oldest complete pairs from the outbound request until it fits 24,000 UTF-16 code units. The API rejects excess context, blank prompts, fields over 4,000 units and bodies over 256 KiB, counting incoming bytes even without Content-Length. Generation has a 15 s deadline, 4,000 output units and 1,024 fragments maximum. One generation per conversation and four total. The API caps connections at 32, header receipt at 5 s and request receipt at 10 s.

## HTTP contract

- GET /api/health returns available, version and status. The proxy reports available false when offline.
- GET /api/providers returns public ID, availability, capabilities and simulation flag.
- POST /api/chat/stream accepts application/json. Example body:

      {"conversation":"example","provider":"demo","context":[{"prompt":"Plan my day","answer":""}]}

- POST /api/chat/clear accepts {"conversation":"example"} and cancels matching work. The UI aborts immediately, clears local history and rotates its ID even when offline.

NDJSON lets a single POST carry JSON input and incremental typed output without a second connection. Each UTF-8 line has a type. A started event precedes fragment events containing text. A single completed (optional usage), failed (safe code) or cancelled ends the stream. Busy or unavailable requests may fail immediately. Invalid HTTP requests receive a non-streaming 4xx. A disconnected socket cannot receive a terminal line. The client marks Stop locally, the proxy destroys the upstream request and the API propagates abort. Stale updates are guarded by abort signals and turn IDs. The decoder retains incomplete lines and multibyte characters and rejects premature EOF.

## Security and extension

scripts/local.mjs configures the Vite proxy programmatically. Both servers bind only to 127.0.0.1. The proxy checks Host and X-Jarvis: local. The API rechecks its own Host, custom header, browser fetch site and exact UI Origin (mandatory on POST). CORS is disabled on Vite. Combined mode injects an in-memory random launch value on the proxy-to-API hop only. Separate debugging pairs the two launchers through a random per-process value shared via their terminals. These browser protections do not authenticate local OS users or prevent a local process from calling the frontend proxy.

Provider adapters accept validated exchanges and an AbortSignal and stream text plus optional usage. Register explicitly. No automatic fallback. The orchestrator is independent of React and maps failures to safe codes. External tools, persistent memory and agents remain deferred.


## Commands and tool execution

server/tools/router.ts inspects only the newest prompt. It returns a validated-at-execution {id,arg} request or null for ordinary chat. /error stays with the demo. Unknown slash commands receive guidance. No provider output, historical prompt or note content is run. src/chat/client.ts omits previous tool results from outbound context.

Executor registration requires an exact ID and permission match in a fixed policy. Each definition in index.ts declares usage guidance, category, argument checks, bounded synchronous handler and safe error text. The tool path shares the generation lock, deadline and abort checks. These bounded synchronous operations cannot be interrupted mid-call. Stop does not undo an already applied change. Future slow handlers need cooperative cancellation. The calculator parses tokens directly. System readings use node:os. No shell, file access or code evaluation is exposed.

Read allows clock, calculator, system, help, lists and note lookup. Write permits explicit creation and reversible completion changes. Delete and task clear require a preview and fresh random challenge bound to the exact action, conversation and store revision. Only 32 challenges can be outstanding. Each expires in 60 seconds. A new request in that conversation invalidates its predecessor. Any successful mutation invalidates old confirmations. The server never trusts a client confirmation flag. This is an accidental-action guard for a single-user local application, not user authentication.

The NDJSON sequence for a command is started, tool, completed. A structured tool result carries ID, text, optional error, preview challenge, metrics or records. The combined visible text budget is 4,000 code units. Validation failures are displayed as command errors. React renders all content as text. The transcript retains snapshots, while current task and note state belongs to the running backend. Earlier list previews are read-only. Task and note IDs are assigned independently by the server.


## Phase 2A decision record | proposed Windows host

The shipped target is Windows 11 x64. Keep React, the existing Node orchestrator, validated local tools and scripted provider. Tauri 2 gives a Rust window host using the installed WebView2 runtime. It avoids shipping a second full browser engine. The tradeoff is a Rust build chain and explicit child-process management. No desktop code is present in this checkpoint.

    Start menu / shortcut
        → Tauri host (single instance, window, tray, child supervision)
            ↔ WebView2 (bundled Vite dist, React, typed IPC channel)
            ↔ private loopback HTTP with launch proof and NDJSON
                → bundled Node x64 + compiled server and shared modules
                    → existing orchestrator → tools / scripted provider

### Ownership and trust

1. Register the single-instance plugin first. A second launch restores and focuses the existing window. Keep a single locked backend owner with starting, ready, stopping and offline states. Prevent a second spawn during retries. No external browser is needed. Desktop development uses a UI-only Vite instance, separate from the existing combined browser workflow.
2. Stage a verified, supported Node 24 x64 runtime under a fixed application-owned sidecar name, include license notices and pin version and checksum. Tauri externalBin expects the build-time suffix -x86_64-pc-windows-msvc.exe. Ship dist-server/server, dist-server/shared and the ESM package metadata as read-only resources. Add a compiled desktop entry calling makeApi and listen. The current api.ts exports a factory and does not start a process by itself. Do not package Vite, npm, dev launchers, node_modules or a global Node prerequisite.
3. Only Rust starts the known executable with the fixed absolute entry path. Avoid PATH lookup, inherited Node injection options, user arguments and shell execution. Give WebView2 only main-window capabilities. Block remote navigation, remote scripts and arbitrary file, process and network commands. Use a restrictive production CSP. Keep pairing and any future credentials out of web assets, command lines, logs and storage.
4. On each launch create a fresh random nonce in Rust and send it over private child stdin. Node must require it before serving. Bind 127.0.0.1 port 0 directly, then return the assigned port and a nonce-bound ready response via the private child pipe. Validate readiness and a health probe within 10 seconds. Never probe and adopt an existing listener or terminate an unrelated process. The browser dev ports 5173 and 5175 are independent of installed mode.
5. Add a desktop transport adapter behind src/chat/client.ts. Only health, provider list, stream, cancel and reset are exposed through typed Tauri commands. Rust sets the exact allowed desktop bridge Origin and Host, local marker and launch header. Keep the existing browser Origin allowlist separate. Reject redirects, arbitrary URLs, verbs and headers. Keep deadlines, context limits and permission checks in Node. No general HTTP proxy or shell capability in the UI.
6. Stream bounded UTF-8 NDJSON records from Rust to a Tauri Channel, maintaining partial line buffers, one terminal outcome and structured tool results. Map each request to its owning window and cancellation handle. Stop, clear, window destruction and disconnect drop the upstream body and cancel generation. Ignore stale IDs. Retain the HTTP adapter and all 45 baseline tests.
7. Show Connecting, Connected, Offline and Retry in Mission Control. Keep drafts and settings usable offline. On child failure stop current requests, inform the user that temporary records have been lost and offer a fresh start. Never replay a mutation or transfer a pending confirmation across restarts. No external AI dependency.
8. Create the Windows child suspended, assign to a non-inheritable kill-on-close Job Object before resuming, and abort startup if containment fails. On Quit reject new work, cancel streams, ask Node to close listeners over its private pipe, wait up to three seconds and terminate only the owned job if needed. Reap the child and close handles. Child stdin EOF is a second shutdown signal. Test normal exit, forced termination and failure during startup.

### Window and distribution

Use the existing navy/cyan layout and original SVG mark. Generate multi-resolution ICO and tray assets from that mark. Start with standard Windows controls, then add an accessible draggable title area with separate labelled minimize, maximize/restore and close buttons. Preserve keyboard tab order, Enter/Space activation, focus outlines, Alt+F4, double-click maximize, resizing, high DPI, reduced motion and a native-frame fallback. Check 1280 × 720 and 1920 × 1200 at 100%, 125% and 150% scaling. Default Close quits. Explicit Hide to tray keeps the session running. Tray offers Show and Quit with equivalent keyboard-accessible window actions.

Prefer a current-user NSIS setup executable and existing Evergreen WebView2. Preflight runtime availability and report a missing runtime without silently installing it. Verify standard-user install, offline launch, upgrade and uninstall. No paid signing planned. Unsigned builds may trigger Windows reputation warnings. Do not bypass security settings.

### Prerequisites and size estimates

Windows 11 Home Single Language 26H2 x64 build 26300.10251, Node 24.20.0 and WebView2 159.0.4402.78 were detected. Node 24 is an LTS line and the web build passed. This particular Windows build still needs native smoke testing. Rust, Cargo, rustup, MSVC and Windows SDK were not detected in standard locations or on PATH. After approval select Microsoft C++ Build Tools with x64/x86 MSVC and one Windows 11 SDK, then rustup stable x86_64-pc-windows-msvc with Cargo. No full IDE required. Recheck installer size and privilege requests before proceeding.

Planning allowances, not measured installations: MSVC and SDK 6–12 GiB combined, Rust with Cargo 1.5–3 GiB, local Tauri tooling and package caches 1–4 GiB, target builds 2–10 GiB. Allow about 11–29 GiB extra development space and reserve 35 GiB for setup peaks. Installer selection can change this. Existing WebView2 needs no additional installation here. Installed node.exe measured 93,381,448 bytes. Web output 379,855 bytes, server output 32,082 bytes. Estimate 100–180 MiB installed binaries/resources and 35–90 MiB compressed setup. Budget 300 MiB for managed WebView data, 25 MiB logs and 500 MiB update staging. Measure and enforce retention before release. Target below 1 GiB initially and always below 5 GB including managed data. Shared Windows components and build caches are outside the app budget.

### Official references reviewed for Phase 2A

- [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and [Node release status](https://nodejs.org/en/about/previous-releases)
- [Sidecar bundling](https://v2.tauri.app/develop/sidecar/) and [Node sidecars](https://v2.tauri.app/learn/sidecar-nodejs/)
- [Rust IPC channels](https://v2.tauri.app/develop/calling-rust/) and [single instance](https://v2.tauri.app/plugin/single-instance/)
- [Window customization](https://v2.tauri.app/learn/window-customization/) and [system tray](https://v2.tauri.app/learn/system-tray/)
- [Windows installer](https://v2.tauri.app/distribute/windows-installer/) and [Windows job objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)
- [Microsoft installation requirements](https://learn.microsoft.com/en-us/visualstudio/releases/2022/system-requirements)

## Phase 2B source implementation | supersedes proposal details above

The existing browser transports remain unchanged. src/chat/desktop.ts selects Tauri IPC in WebView2. src-tauri/src/main.rs registers a single instance, a native decorated window, Show/Quit menu and explicit hide command. The original vector mark is in src-tauri/mark.svg. The standard Windows frame is intentional for keyboard and scaling support. The Tauri config bundles dist, compiled backend resources, Node license and a target-suffixed Node external binary. scripts/desktop.mjs stages the build host's Node 24 x64. The signature was checked on this machine. Reverify the runtime before every distribution.

The implemented flow differs from the initial Rust HTTP proxy design. Rust owns fixed stdin/stdout pipes and generation channels. Only stream, clear and cancel frames with bounded IDs pass through request. The other IPC operations are connected, reconnect and hide_to_tray. The Node sidecar generates its own random launch value and keeps it inside the Node process. server/desktop.ts waits for the parent start signal, binds the existing API on 127.0.0.1:0, probes health and forwards validated operations over internal HTTP. Neither the ephemeral port nor the launch value is required by the webview. Request cancellation uses the stream ID and AbortController. No mutation is queued for retry. Process restarts lose temporary records.

src-tauri/src/host.rs starts the fixed executable with a cleared environment except SystemRoot. Startup is gated by a private pipe rather than suspended process creation. Before sending start, the owner assigns the child to a Windows kill-on-close job. Failed assignment kills the child. Startup has a 10-second child deadline and 11-second host watchdog. The host checks epochs before delivering events. EOF fails outstanding streams and makes manual reconnect available. Dropping the host closes stdin for graceful shutdown and waits up to three seconds before terminating the owned child. Native supervision, tray, IPC and packaging are source-level designs pending compilation and Windows testing.

scripts/check-desktop.mjs and scripts/test-native.ps1 are opt-in QA harnesses only. They target the release or hash-matched installed app, create a test-only WebView2 data folder and loopback debugging session, and intentionally stop only the test sidecar and host to check recovery and containment. They are not included in the desktop resources. The shared UI scenarios include both viewport sizes. Offline emulation in the harness should be supplemented with an actual offline cold start.

## Phase 3 | Browser Mission Control

    App → useChat → local proxy → paired Node API → command router → local tools or scripted stream
     ├─ Navigation → GET /api/telemetry → OS counters
     └─ activity → Visualizer → lazy Scene → Fiber → Three.js → WebGL2
                            └─ SVG fallback

The visible system panel polls every two seconds. The server derives utilization from idle and total CPU time deltas, discards stale intervals and bounds history to 48 readings. Memory and uptime come from the host. Pairing stays in the proxy. Native telemetry would need a corresponding IPC path. The Tauri host is unchanged and WebView2 remains untested.

The draft drives receiving. Request dispatch drives processing. X-Jarvis-Route identifies tool activity, including a brief visible indication for fast commands. Streamed scripted text drives simulated generation. Challenges, completion, cancellation, errors and lost connectivity use the actual turn and health status. The state label complements color and speed. History fills the composer without submitting it.

Scene.tsx uses a procedural sphere shader, rotating orbit geometry, shared satellite meshes, point clouds, network lines and eased camera movement. Three.js 0.188.0 and React Three Fiber 9.8.2 supply the renderer. @types/three 0.188.0 is development-only. No Drei helpers or remote assets are needed.

Low, Balanced and High cap particles per layer at 600, 1600 and 3200 and pixel ratio at 1, 1.35 and 1.75. The controller steps down below 35 FPS and recovers above 55 up to the selected ceiling. Hidden views suspend rendering. Reduced motion renders on demand. Missing WebGL2 or context loss leaves a 2D core and working conversation.
