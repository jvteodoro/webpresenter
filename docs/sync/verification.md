# Implementation order and verification contract

[Specification index](README.md) · WP-TEST · all target hardware is currently UNTESTED.

## Agent work queue

Use small reviewable changes. Start WP-01 and the deterministic simulation independently. Record hardware blockers separately and continue software tests. Never silently substitute emulator results for physical qualification.

| Slice | Depends on | Deliverable and exit evidence |
| --- | --- | --- |
| WP-00 | baseline | Freeze fixtures for legacy messages, timed songs, narrator guard, rest, timers, mixer and reconnect. Record baseline suite outcomes and environment |
| WP-01 | WP-00 | [TV spike](tizen.md) and device matrix. Report whether WGT persists and a verified local file opens and remains silent offline |
| WP-02 | WP-00 | [Time estimator](protocol.md) behind injectable clocks in protocol tests, desktop and TypeScript. Shared JSON vectors, deterministic delay generator, distribution report |
| WP-03 | WP-02 | Negotiation, v2 codec fixtures and barrier with fake players. Test all deadlines and legacy refusal before physical playback |
| WP-04 | WP-00, WP-03 | [Output reducer](outputs.md), migration, directed delivery, per-view manifests, owner-only progress and role-filtered SSE. Integration tests with three sockets |
| WP-05 | WP-01, WP-03 | Production Tizen adapter and desktop parity for negotiated capabilities. Release assets, key-free packaging instructions, failure diagnostics and soak results |
| WP-06 | WP-04 | Angular output selection, linked controls, timers and stage preview. Playwright confirms keyboard focus, access control and exclusion disclosure |
| WP-07 | bench can start after WP-00 | [Optical instrument](optics.md), schematic, firmware, loopback evidence, raw CSV parser, estimator and synthetic wrap/bias tests |
| WP-08 | WP-04–07 | Locked calibration and independent comparison, failure drills, maintenance and fallback rehearsal. Publish a per-profile go/no-go report |

Recommended paths for new work: `player-web-core/`, `player-tizen/`, `hardware/optical-probe/`, `tools/sync-lab/` and `protocol/src/test/resources/sync/`. Avoid creating a second server or replacing JavaFX. Retain Gradle module conventions. Generate TypeScript contract fixtures from the Java codec and decode the TypeScript round-trip in Java. Every slice includes tests, rollback notes and updated capability documentation.

## Deterministic acceptance vectors

Use virtual time and a seeded scheduler. No sleeps in correctness tests. Times in microseconds unless explicitly marked.

| Test | Input | Required result |
| --- | --- | --- |
| T01 | p1=1000000, s2=1023400, s3=1023500, p4=1000900 | r=800, offset=+23000 |
| T02 | symmetric truth offset 0, then f=900, g=100 | measured bias +400, RTT=1000. Flag the limitation in report |
| T03 | a=1, x0=0, y0=23000, T=10000000, D=24000 | local fire=9953000, mapped call=9976000 |
| T04 | known slope 1.000050, exact symmetric samples every 2 s for 60 s | fitted rate +50 ppm within 1 ppm. Free-running mismatch over 1800 s is 90 ms |
| T05 | jump UTC by one hour, monotonic time continuous | same scheduled local deadline. Sleep or server epoch change invalidates it |
| T06 | F=9976000, B=100000 | ARMED cutoff=9776000, COMMIT acceptance cutoff=9876000. Equality accepted, +1 rejected |
| T07 | duplicate COMMIT then old CANCEL, duplicate END after replay of same item | one fire, stale key ignored, one narration only |
| T08 | one missing READY, then one missing ARMED | strict mode emits zero COMMITs. Uncommitted timers never fire |
| T09 | drop final COMMIT to one device, then kill server | delivered peers can fire, other peer expires. Log partial outcome or unknown on restart, no invented success |
| T10 | A stage-only seek while audience is resting, then linked subset command | first affects stage only, second conflicts. No stage cue or private media URL in public traffic |
| T11 | two ends in reverse order, owner reconnect, old socket reports a slide | only current authority changes position. Test manual Next at 1499 and 1501 ms after auto-narration |
| T12 | missing file, capacity exhausted, decoder busy, mute failure, seek incomplete | diagnostic and no strict READY for each |
| T13 | optical normal +25 ms, swapped +23 ms, channel bias +1 ms | B advanced by 24 ms. Synthetic compensated median 0. Reject missing pair and test both wraps |
| T14 | mixed legacy/v2, revoked token, malformed required key, repeated REST_ALL | no unsupported type, no unauthorized control, no armed callback survives emergency rest |
| T15 | continuous 30 min, 50 ppm rate mismatch, noisy reports and audio route | quantify open-loop slope, compare corrections. PA never seeks automatically |

Add randomized trials with independent forward and reverse delays, congestion bursts, event-loop stalls, stale replies, changing epochs, duplicate application messages and dropped connections. TCP preserves order within a socket. Model cross-connection reordering explicitly. Assert that no uncommitted execution starts, no stale generation mutates current state, and no command leaks into an unrelated timeline.

## Physical decision rule

Declare the matrix before collecting evidence. Per supported profile perform at least 200 independent validation attempts across ≥2 sessions for each condition. Use randomized blocks with the same fixture and membership:

- A: current global start with 300 ms lead on compatible legacy receivers, or a documented emulation without clock correction on test adapters.
- B: synchronized clocks and prepared decoders with D=0.
- C: B plus frozen optical advance. Evaluate sustained correction separately.

Compare A→B and B→C. Report operator-to-light latency separately when instrumented, otherwise report operator-to-API latency and mark physical latency unknown. Publish all attempts including invalid measurements and aborted starts. Invalid instrument records cannot count as synchronized trials. Repeat invalid trials to reach the minimum valid count, preserving the original denominator. Fail qualification if invalid fraction exceeds 1%, if any unexplained required start is missing in nominal conditions, or if any unintended PA sound or private-content leak occurs.

| Gate | Initial acceptance for C | Stretch |
| --- | --- | --- |
| Common-light rig | p95 residual ≤1 ms | repeat after remount |
| Clock health | U≤5 ms at strict arm | ≤1 ms |
| Absolute pair skew, cuts | p95 ≤33 ms | p95 ≤1000/60 ms |
| Absolute pair skew, prepared video start | p95 ≤50 ms | p95 ≤1000/60 ms |
| 30-minute markers | max absolute skew ≤50 ms | ≤20 ms |
| Manual lyric response | p95 operator-to-API ≤150 ms for pre-staged fast path | ≤80 ms |

Add the bounded measurement uncertainty to observed optical metrics before comparison. Unknown bounds mean inconclusive. A 300 ms lead cannot pass the manual-response gate. Implement a separate measured, pre-staged slide path using the same commit guards with reduced B and lead floors only after profiling. If the floor cannot safely shrink, mark fast manual mode unavailable. These are venue targets, not industry standards. Do not infer phase lock from one passing percentile.

## Regression and operations

From repository root with the [documented prerequisites](../../README.md), run:

```sh
./gradlew :protocol:test :server:test :player:test
./gradlew build
(cd web && npm ci && npm test)
# With the documented infrastructure and server running
(cd web && npm run e2e)
```

Add equivalent locked builds and tests for new modules. Report skipped tooling, hardware and CI accurately. Preserve redacted evidence by build SHA, fixture hashes, settings, seeds, raw data digest, analysis version, p50/p95/p99/max, invalid counts, decision and rollback owner.

Before a service verify receiver identity, clock health, plan hashes, stage privacy, mute, live PA, rest and emergency controls. Rehearse disconnect and fallback with the actual team. On degradation stop pending cues, isolate the faulty device, switch to the verified desktop path and check PA once. To roll back, rest all outputs, stop the v2 session, disable the feature, restart in single-timeline mode and admit only approved legacy destinations. Remove stage-only assets before restoring any global broadcast. Never broadcast a private plan during recovery.
