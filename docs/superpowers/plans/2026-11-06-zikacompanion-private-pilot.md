# ZikaCompanion Private Pilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans task-by-task.

**Goal:** Connect allowlisted ZikaCompanion desktops to Liga Zikachu production with revocable browser authorization, real events, and narrowly-confirmed actions.

**Architecture:** Add opt-in private companion records and token/event storage in Prisma. Route handlers enforce pilot env gating and allowlist before device-code authorization, SSE replay, profiles, and action execution. The WPF client replaces its simulator behind interfaces only after a real connection is active.

**Tech Stack:** Next.js route handlers, Prisma/PostgreSQL, Zod, Node crypto, SSE, .NET 8 WPF, DPAPI, xUnit.

**Spec:** `docs/superpowers/specs/2026-11-06-zikacompanion-design.md`

## Global Constraints

- Production pilot is private: require `ZIKACOMPANION_PILOT_ENABLED=true` and `ZIKACOMPANION_PILOT_USER_IDS` on every companion route.
- Outside allowlist return 404; no player-facing pages, menus, promotion, or download links.
- Use system-browser device authorization; no password or embedded WebView.
- Store refresh-token hashes only; desktop protects refresh token with DPAPI.
- Events are reactive only; no scheduled pre-alerts.
- Direct actions are limited to confirmed collection of an expedition and weekly-league confirmation; all other events deep-link only.

## Review Focus

- Allowlist bypass or disabled pilot returning a distinguishable response.
- Token replay/rotation/revocation and SSE termination.
- SSE reconnect duplicates or missed events.
- Action ownership/idempotency and companion confirmation.
- Existing notification paths changing behavior for non-pilot users.

---

### Task 1: Private pilot persistence, gate, and device authorization

**Files:** Modify `prisma/schema.prisma`; create manual migration, `src/lib/companion/pilot.ts`, `src/lib/companion/auth.ts`, tests, and device authorization/approve/exchange routes.

- [ ] Write failing tests for disabled pilot and non-allowlisted users returning 404, one-time 10-minute code, 15-minute access token, 30-day rotating refresh token, and revoked refresh failure.
- [ ] Implement Prisma device/hashed-token/authorization records and gate helpers.
- [ ] Implement browser approval using existing authenticated session; never accept password from desktop.
- [ ] Run `npx prisma validate && npx tsc --noEmit` plus focused tests; commit `feat: add private companion linking`.

### Task 2: Reactive event store, SSE, and game emitters

**Files:** Create `src/lib/companion/events.ts`, tests, SSE route, profile route; modify only existing event transition modules for expedition, Arena, weekly league, league/rush and internal pushup notification emission.

- [ ] Write failing tests for deduplication, `Last-Event-ID` replay, 30-second heartbeat revocation, and event types/routes.
- [ ] Create events after existing notification preference/cooldown checks and only for linked pilot devices.
- [ ] Expose authenticated profile and SSE with device revalidation.
- [ ] Verify typecheck/focused tests; commit `feat: stream private companion events`.

### Task 3: Confirmed safe actions and audit trail

**Files:** Create companion action route/service/tests; modify expedition and weekly-league service only where an existing server-side action is reusable.

- [ ] Write failing tests for ownership, stale state, allowlist, idempotency by `eventId + actionId`, and rejection of Arena/resource-spending actions.
- [ ] Implement `COLLECT_EXPEDITION` and `CONFIRM_WEEKLY_LEAGUE`; record device/event/action/result metadata without secrets.
- [ ] Verify tests/typecheck; commit `feat: add confirmed companion actions`.

### Task 4: WPF account connection and real event adapter

**Files:** Add session/API/SSE services and xUnit tests under `windows-companion/`; modify tray/overlay to expose Link Account, Disconnect, and confirmed action buttons.

- [ ] Write failing tests for browser link polling, DPAPI persistence, 401 reset, replay dedupe, action confirmation, and simulator fallback when unlinked.
- [ ] Implement client against Tasks 1–3; preserve local simulator when no account is linked.
- [ ] Verify `dotnet test windows-companion/ZikaCompanion.sln` and Release build; commit `feat: connect companion private pilot`.

### Task 5: Production-pilot verification and rollback controls

**Files:** Create `docs/zikacompanion-private-pilot-runbook.md`; modify `.env.example`.

- [ ] Document exact env variables, single-user allowlist rollout, token/device revocation, disabled-pilot rollback, and no-secret log checks.
- [ ] Add an admin-free scripted local smoke test using test fixtures; do not send a real notification or action.
- [ ] Run project and companion tests/build; commit `docs: add companion pilot runbook`.
