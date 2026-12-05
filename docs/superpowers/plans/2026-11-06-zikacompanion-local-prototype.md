# ZikaCompanion Local Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create a local-only Windows WPF proof of concept of the ZikaCompanion overlay with simulated Liga Zikachu events.

**Architecture:** Add an isolated `windows-companion/` .NET 8 WPF solution. It has no network, database, Next.js, Prisma, or existing-game dependency: an in-memory event simulator drives a transparent always-on-top mascot overlay and a tray menu.

**Tech Stack:** .NET 8 WPF, xUnit, Windows Forms NotifyIcon interop.

**Spec:** `docs/superpowers/specs/2026-11-06-zikacompanion-design.md` (local-prototype scope override: all server integration is deferred).

## Global Constraints

- Work only in `windows-companion/`; do not edit `src/`, `prisma/`, `android-webview/`, or `windows-transmitter/`.
- No HTTP requests, credentials, game account data, player-facing pages, database migrations, or server events.
- Target `net8.0-windows` and Windows 10/11 x64.
- Use simulated `EXPEDITION_COMPLETED`, `ARENA_ATTACK_AVAILABLE`, and `ARENA_EXIT_AVAILABLE` events.
- Transparent borderless `Topmost` overlay; it must not appear in the taskbar.
- Keep placeholder Pokémon-like art and audio replaceable and local only.

## Review Focus

- Idle mascot must not block clicks in applications behind it — tested in Task 3.
- Alert balloon must accept clicks and expose a close action — tested in Task 3.
- Pause/quiet mode must consolidate queued events without repeated audio — tested in Task 2.
- Saved position must be clamped to the active working area — tested in Task 3.
- No project file may reference network, game backend, or existing transmitter assemblies — checked in Task 1.

---

### Task 1: Scaffold an isolated, buildable WPF prototype

**Files:** Create `windows-companion/ZikaCompanion.sln`, `windows-companion/src/ZikaCompanion.App/ZikaCompanion.App.csproj`, `App.xaml`, `App.xaml.cs`, `windows-companion/tests/ZikaCompanion.Tests/ZikaCompanion.Tests.csproj`, and `PrototypeIsolationTests.cs`.

**Interfaces:** Produce buildable app and test projects; later tasks add simulator and UI.

- [ ] Write `PrototypeIsolationTests` to assert the app project targets `net8.0-windows` and contains no project references or `HttpClient` package.
- [ ] Run `dotnet test windows-companion/tests/ZikaCompanion.Tests/ZikaCompanion.Tests.csproj`; expect failure before projects exist.
- [ ] Create the WPF solution and xUnit project with no references outside `windows-companion/`.
- [ ] Run `dotnet test windows-companion/tests/ZikaCompanion.Tests/ZikaCompanion.Tests.csproj && dotnet build windows-companion/ZikaCompanion.sln -c Release`; expect pass.
- [ ] Commit only `windows-companion/` with message `feat: scaffold local ZikaCompanion prototype`.

### Task 2: Simulate timing events and alert-queue behavior

**Files:** Create `windows-companion/src/ZikaCompanion.App/Domain/CompanionEvent.cs`, `Services/SimulatedEventService.cs`, `Services/AlertQueue.cs`, `Services/AudioAlertService.cs`; add `AlertQueueTests.cs`.

**Interfaces:** Produce `CompanionEvent`, `SimulatedEventService.Start()`, `AlertQueue.Enqueue(CompanionEvent)`, `AlertQueue.ResumeSummary()`, and `AudioAlertService.Play()` for Task 3.

- [ ] Write tests for duplicate event suppression, pause/quiet queue retention, and one silent summary when resumed.
- [ ] Run the test project; expect failure for missing services.
- [ ] Implement a local timer-based simulator that emits the three specified event types and never contacts external resources.
- [ ] Implement queue state plus a system-beep-based placeholder audio service; only live, unmuted alerts play sound.
- [ ] Run `dotnet test windows-companion/tests/ZikaCompanion.Tests/ZikaCompanion.Tests.csproj`; expect pass.
- [ ] Commit only `windows-companion/` with message `feat: simulate companion timing alerts`.

### Task 3: Build the mascot overlay, balloons, animation, and tray controls

**Files:** Create `MainOverlayWindow.xaml(.cs)`, `OverlayViewModel.cs`, `TrayHost.cs`, `Assets/placeholder-mascot.svg`, `README.md`; add `OverlayPolicyTests.cs`.

**Interfaces:** Consume Task 2 events and queue; produce the local runnable `ZikaCompanion.App` overlay.

- [ ] Write tests for topmost/taskbar settings, idle click-through policy, interactive balloon policy, work-area position clamp, and pause/resume summary display.
- [ ] Run test project; expect failure for overlay policy.
- [ ] Implement a transparent borderless WPF overlay with walk/idle/alert animations, a temporary mascot asset, 8-second speech balloons, and a close control.
- [ ] Implement the tray menu: trigger each simulated event, pause/resume, mute, restore to primary monitor, and exit. Do not add settings/login/network controls.
- [ ] Document local startup and explicitly state that the prototype cannot access Liga Zikachu or be seen by players.
- [ ] Run `dotnet test windows-companion/tests/ZikaCompanion.Tests/ZikaCompanion.Tests.csproj && dotnet build windows-companion/ZikaCompanion.sln -c Release`; expect pass.
- [ ] Commit only `windows-companion/` with message `feat: add local animated companion overlay`.

## Self-review

- The plan delivers the requested visible desktop behavior while enforcing local-only isolation.
- The WPF app receives only simulated in-process events; no task can modify player-facing app code or backend state.
- Each review-focus risk has an owning test in the corresponding task.
