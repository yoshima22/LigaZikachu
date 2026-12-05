# ZikaCompanion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a Windows WPF desktop companion linked to a Liga Zikachu account, with mascot-led expedition and Arena Z alerts.

**Architecture:** A new `windows-companion/` .NET 8 WPF solution remains independent of the WinForms transmitter. Next.js adds device authorization and an authenticated SSE feed; the client protects its refresh token, replays/deduplicates events, and projects them through a transparent overlay and tray icon.

**Tech Stack:** .NET 8 WPF, Windows DPAPI, xUnit, Next.js 15, Prisma/PostgreSQL, NextAuth, Zod, SSE.

**Spec:** `docs/superpowers/specs/2026-11-06-zikacompanion-design.md`

## Global Constraints

- Target Windows 10/11 x64 and `net8.0-windows`.
- Do not modify, convert, or reference `windows-transmitter`.
- The transparent, borderless, `Topmost` overlay must not appear in the taskbar.
- Store refresh credentials through Windows DPAPI; never store a player password.
- Support exactly `EXPEDITION_COMPLETED`, `ARENA_ATTACK_AVAILABLE`, and `ARENA_EXIT_AVAILABLE` initially.
- Retain alerts during pause, quiet hours, or disconnect; resume with one silent summary.
- Keep Pokémon placeholders in replaceable asset packages.

## Review Focus

- Revoked or expired credential: Task 3 tests local credential deletion and return to linking on `401`.
- Reconnect replay: Task 4 tests `Last-Event-ID` and duplicate-ID suppression.
- BRT quiet-hours edge: Task 5 tests silent consolidated resumption.
- Hit testing: Task 5 tests idle click-through and interactive balloon behavior.
- Multiple monitors: Task 5 tests clamping a saved off-screen position.

---

### Task 1: Companion persistence and domain events

**Files:** Modify `prisma/schema.prisma`; create `prisma/migrations-manual/20261106_companion_devices.sql`, `src/lib/companion/events.ts`, `src/lib/companion/events.test.ts`.

**Interfaces:** Produce `CompanionEventType`, `createCompanionEvent(input)`, and `listEventsAfter(deviceId, lastEventId?)`.

- [ ] Write tests asserting events have ID/type/title/message/deepLink/time and replay strictly after a supplied ID.
- [ ] Run `npx tsx --test src/lib/companion/events.test.ts`; expect failure for missing module.
- [ ] Add Prisma `CompanionDevice`, hashed `CompanionRefreshToken`, and `CompanionEvent` models related to `User`; index device replay by `(deviceId, createdAt)`.
- [ ] Implement the defined functions, refusing creation/replay for a revoked device.
- [ ] Run `npx prisma validate && npx tsx --test src/lib/companion/events.test.ts`; expect pass.
- [ ] Commit: `feat: persist companion devices and events`.

### Task 2: Browser authorization, profile, and preferences API

**Files:** Create `src/lib/companion/auth.ts`, `src/lib/companion/auth.test.ts`, and route handlers under `src/app/api/companion/` for `device-authorizations`, `[authorizationId]/approve`, `[authorizationId]/exchange`, `profile`, and `preferences`.

**Interfaces:** Produce `createDeviceAuthorization()`, `approveDeviceAuthorization()`, `exchangeDeviceAuthorization()`, `refreshCompanionAccessToken()`, and `requireCompanionDevice(request)`.

- [ ] Test a 10-minute one-time authorization, a 15-minute access token plus rotating refresh token, and revocation blocking refresh.
- [ ] Run `npx tsx --test src/lib/companion/auth.test.ts`; expect failure.
- [ ] Implement random device codes and SHA-256 refresh-token hashes. Use the logged-in web session only for approval and Bearer tokens for companion calls.
- [ ] Add Zod-validated routes: authorization URL, approve, exchange, profile (owned mascots and selected mascot), and preference patch (categories, volume, quiet hours, mascot, cooldown).
- [ ] Run `npx tsc --noEmit && npx tsx --test src/lib/companion/auth.test.ts`; expect pass.
- [ ] Commit: `feat: add companion account linking`.

### Task 3: SSE feed and game event producers

**Files:** Create `src/app/api/companion/events/route.ts`, `src/app/api/companion/devices/[deviceId]/revoke/route.ts`; modify `src/lib/companion/events.ts` and its test.

**Interfaces:** Consume Task 1 replay and Task 2 authorization; produce `GET /api/companion/events` with `Last-Event-ID` support.

- [ ] Extend tests for cursor replay, revoked authorization, and SSE `id`, `event`, JSON `data` fields.
- [ ] Run event tests; expect failure.
- [ ] Emit replay then heartbeat every 30 seconds; verify device validity on heartbeats and end streams of revoked devices.
- [ ] At existing expedition-completion and Arena Z state transitions, call `createCompanionEvent` after existing notification preference/cooldown checks, with stable deep links.
- [ ] Run `npx tsc --noEmit && npx tsx --test src/lib/companion/events.test.ts`; expect pass.
- [ ] Commit: `feat: stream companion alerts`.

### Task 4: .NET core client and durable event queue

**Files:** Create `windows-companion/ZikaCompanion.sln`, Core project at `windows-companion/src/ZikaCompanion.Core/`, test project at `windows-companion/tests/ZikaCompanion.Core.Tests/`; add `CompanionEvent.cs`, `CompanionSession.cs`, `SseEventClient.cs`, `QueuedAlertStore.cs`, and tests.

**Interfaces:** Produce `ICompanionSession`, `ISseEventClient`, and `IQueuedAlertStore` for the WPF layer.

- [ ] Test reconnect using last event ID, duplicate suppression, and clearing DPAPI credentials after `401`.
- [ ] Run `dotnet test windows-companion/tests/ZikaCompanion.Core.Tests/ZikaCompanion.Core.Tests.csproj`; expect failure.
- [ ] Define `CompanionEvent(string Id, CompanionEventType Type, DateTimeOffset CreatedAt, string Title, string Message, Uri DeepLink)` and an `ICredentialStore` using `ProtectedData` key `LigaZikachu.ZikaCompanion.RefreshToken`.
- [ ] Implement refresh, SSE parsing, 60-second-max exponential reconnect, and queue persistence in `%LocalAppData%\\LigaZikachu\\ZikaCompanion`.
- [ ] Run the preceding `dotnet test`; expect pass.
- [ ] Commit: `feat: add companion desktop event core`.

### Task 5: WPF mascot overlay and tray controls

**Files:** Create WPF project `windows-companion/src/ZikaCompanion.App/` including `App.xaml`, `MainOverlayWindow.xaml(.cs)`, `OverlayViewModel.cs`, `TrayHost.cs`, placeholder `Assets/manifest.json`, and `OverlayPolicyTests.cs` in Core tests.

**Interfaces:** Consume Task 4 interfaces and run application process `ZikaCompanion.App`.

- [ ] Test quiet-hours summary/no per-event audio, click-through idle behavior, balloon hit testing, and working-area clamping.
- [ ] Run Core test project; expect failure.
- [ ] Add states `Idle`, `Walk`, `Alert`, `Celebrate`; configure transparent background, topmost/no taskbar/no chrome, and toggle Win32 click-through outside interactive controls.
- [ ] Load replaceable sprite sequences, show balloons for 8 seconds, play one live-event audio, open deep links with `Process.Start`, and implement tray Pause/Resume, Mute, Preferences, Restore Primary Monitor, Exit.
- [ ] Resume should drain retained alerts as a single no-audio summary.
- [ ] Run `dotnet test windows-companion/tests/ZikaCompanion.Core.Tests/ZikaCompanion.Core.Tests.csproj && dotnet build windows-companion/ZikaCompanion.sln -c Release`; expect pass.
- [ ] Commit: `feat: add animated desktop companion overlay`.

### Task 6: Linking UI, packaging, and release verification

**Files:** Create `LinkAccountWindow.xaml`, `PreferencesWindow.xaml`, `Installer/ZikaCompanion.wxs`, `CompanionFlowTests.cs`; modify `.gitignore`.

- [ ] Test link completion, selected-mascot load, preferences round trip, and revoked device returning to linking.
- [ ] Run Core tests; expect failure.
- [ ] Open the authorization URL in default browser; poll exchange while valid; render only profile mascots; persist preferences through Task 2 API.
- [ ] Add WiX installer definition and ignore `.superpowers/` at root.
- [ ] Run `npx tsc --noEmit && npx prisma validate && dotnet test windows-companion/tests/ZikaCompanion.Core.Tests/ZikaCompanion.Core.Tests.csproj && dotnet publish windows-companion/src/ZikaCompanion.App/ZikaCompanion.App.csproj -c Release -r win-x64 --self-contained false`; expect all pass and publish output contains `ZikaCompanion.App.exe`.
- [ ] Commit: `feat: package account-linked ZikaCompanion`.

## Self-review

- Tasks 1–3 cover backend identity, preferences, event production and delivery; Tasks 4–6 cover protected desktop reception, overlay behavior, packaging, and asset replacement.
- Event IDs map from SSE `id` to `CompanionEvent.Id`; Core owns queue semantics consumed by WPF.
- The five review risks each have a task-level test. Android, game automation, and final licensed art are intentionally excluded by the spec.
