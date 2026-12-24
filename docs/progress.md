# Resume checkpoint | Phase 2B blocked during native compilation

Use npm.cmd run dev and http://127.0.0.1:5173/. Enter /help. The API binds to 127.0.0.1:5175. Combined mode pairs automatically. Separate launchers now require a temporary local pairing step.

Implemented local arithmetic, date and time with offsets, OS snapshots, temporary tasks and notes, restricted command execution and server-checked destructive confirmations. Only scripted conversation is registered. No live model or persistence.

Verified typecheck, lint, 45/45 tests across four files and both builds. Edge passed 1920 × 1200 and 1280 × 720 including tools, confirmation, settings, cancellation and reconnection. Separate debug pairing and direct unpaired API rejection passed. The normal launch returned 30 for /calc 15% of 200 and empty task and note lists.

Workspace about 204.05 MiB, dependencies and caches 201.35 MiB, frontend output 379,805 bytes, backend output 32,082 bytes. No new packages.

## Local checkpoint and recovery

Repository C:\Anubhav\J.A.R.V.I.S V2, branch master. The root commit includes Phase 1, the Phase 2A review and this document. Resolve its immutable ID with git rev-list --max-parents=0 HEAD and inspect with git show --stat followed by that ID. Expected subject:

    Complete Phase 1 - Functional JARVIS V2 prototype

No remote or push. After a break check git status --short, node --version and npm.cmd --version. Use npm.cmd ci only when restoring dependencies from package-lock.json. Run npm.cmd run typecheck, npm.cmd run lint, npm.cmd test and npm.cmd run build. Phase 2A reran all four successfully with 45 passing tests. npm.cmd run check:browser uses Edge and refreshes screenshots. For normal use npm.cmd run dev starts both services. Ctrl+C ends the session and loses temporary notes/tasks.

Phase 2A audit found Windows 11 x64, Node 24.20.0 and WebView2 ready. No Rust/Cargo, MSVC or Windows SDK detected. About 350 GiB free. No desktop dependencies installed. See architecture.md for the launch protocol, security boundaries, official references and estimates. Allow 11–29 GiB extra for development, reserve 35 GiB. Estimate 100–180 MiB installed plus managed data.

## Phase 2B | resume here

Base ff1e05badac2063ad6290d0cc1266bba65b19fba remains HEAD. Phase 2B edits and new files are in the working tree, not in that commit. Preserve the working tree including untracked sources before moving environments. Do not reset or clean. No remote. No Phase 3 work.

Installed using one approved Microsoft UAC request: Build Tools 2022 17.14.38010.16, compiler 19.44.35230.0 (MSVC 14.44.35207), SDK 10.0.26100.0. User-level Rustup 1.29.4, rustc and cargo 1.101.0 x86_64-pc-windows-msvc. Rustup did not edit PATH. Node 24.20.0 and WebView2 159.0.4402.78 reused. Tauri API 2.13.0, CLI 2.13.1, Rust tauri 2.13.1, tauri-build 2.8.1, single-instance 2.5.5, serde_json 1.0.157, windows-sys 0.61.2. Cargo.lock is present and the offline Windows dependency tree resolved. Slow downloads were retried using the official Rust distribution and a temporary local relay for official crates.io downloads. No persistent custom registry configuration.

Tool directories measured about 5.46 GiB combined including SDK, build tools, installer, package cache, Cargo and Rustup. Directory sums include shared files and possible hard links. Before setup C free was 375,627,927,552 bytes. After temporary download cleanup it was 366,637,965,312 bytes. The 8.37 GiB change includes unrelated OS activity. V2 workspace about 333 MiB. Staged signed Node runtime 93,381,448 bytes, SHA-256 5C976096E04E5C2C1F091938926234CC9FBEBFE9787DDD149351B3B0ECC707B5. No installed footprint or native memory readings yet.

Passed typecheck, lint, 47 Vitest tests (45 original plus 2 process/pipe tests), Vite and server builds, staged runtime tests without global Node on PATH, and Edge browser checks at both requested sizes. The six refreshed browser screenshots are not native evidence. Rust linked a smoke executable. Windows Application Control blocked its execution, cargo-fmt, and the quote/proc-macro2/serde_core build helpers. Both cargo test and desktop:build stopped before the app crate compiled. Windows Code Integrity Operational event 3077, OS error 4551. Local ignored logs .cache/native-cargo.log and .cache/desktop-build.log. No policy changes. Do not attempt to bypass. Obtain an approved development environment or administrator review before resuming.

1. On an authorized machine verify git status and both lockfiles. In PowerShell use $env:Path="$HOME\.cargo\bin;"+$env:Path if needed. Check rustc -Vv, cargo -V, then npm.cmd run desktop:build to stage resources and build. Check the 35 GiB development ceiling before continuing.
2. Run cargo fmt --manifest-path src-tauri/Cargo.toml -- --check, cargo test --locked --manifest-path src-tauri/Cargo.toml and npm.cmd run check:sidecar. Resolve any Rust/Tauri diagnostics. Two Rust tests are pending. Run npm.cmd run desktop:dev separately and verify native controls, scaling and tray Show/Quit. Close it before QA.
3. On a clean test session run .\scripts\test-native.ps1 in PowerShell under normal policy. Record screenshots, memory samples, dynamic port, cancellation, duplicate launch, restart and job cleanup results. Verify offline cold start. Repeat after installing with .\scripts\test-native.ps1 -Installed. Check the actual install path before testing. Validate current-user NSIS install, launch and uninstall. Record exact installer path, file sizes, managed data and idle/active memory. No native UI, installer or release claims until verified.
4. Repeat browser and TypeScript regression checks. Update this record and stop at Phase 2B.
