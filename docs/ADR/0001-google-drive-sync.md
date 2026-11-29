# ADR 0001: Google Drive AppData for Cross-Device Sync

**Date**: 2026-07-09
**Status**: Accepted

## Context

CH Classroom Hub needs to sync user preferences, hidden courses, task completion states, personal notes, timetables, academic records, and manual exams across devices. Running a dedicated backend database would add hosting cost, server maintenance, and another layer of user data management.

## Decision

Use the Google Drive AppData API (`https://www.googleapis.com/auth/drive.appdata`) as the remote sync store using a **Single-Writer Per-Device + Compacted Base Snapshot** model:
- Each device writes its changes exclusively to its own file (`ch_dev_<deviceId>.json`) to eliminate concurrent `PATCH` lost updates under Google Drive API v3's lack of atomic `If-Match` CAS.
- Periodic compaction merges device files back into `classroom_hub_sync_settings.json` for fast cold boot and 100% backward compatibility with v2 clients.
- Regenerable API caches (`resources`, `topics`) stay local-only so Drive payloads fit safely under the 64 KiB `pagehide` `keepalive` limit.

## Rationale

- **No backend required**: Keeps the app a pure static SPA hosted on Vercel.
- **Private per-user storage**: Files in `appDataFolder` belong to the user's own Google Drive and are hidden from normal Drive browsing and other applications.
- **Single sign-in flow**: Users already sign in with Google for Classroom, so Drive sync does not require a second account.

## Consequences

- **Trade-off**: Google Drive requests are slower than a dedicated database API and lack server-side CAS locks.
- **Mitigation**: All reads come from local scoped storage first (`StorageRepository` with an in-memory cache + persistent offline outbox). Cross-tab sync is serialized via Web Locks API (`navigator.locks`) and `BroadcastChannel`. Syncing checks per-file `headRevisionId`/`modifiedTime` before downloading `alt=media`, merges entities and preferences deterministically via Hybrid Logical Clocks (HLC), per-field LWW registers, Observed-Remove preference maps, and 180-day tombstones, and verifies payload checksums with automatic Google Drive Revisions API recovery on corruption.
