# Time and execution contract

[Specification index](README.md) · WP-TIME and WP-WIRE · design v2

## 1. Timebase [R1–R4, N1–N2 in the evidence map](references.md)

Use a random serverEpoch UUID at process start. Define S in integer microseconds since a server System.nanoTime() origin, P since a player monotonic origin (Java nanoTime differences or Math.round(performance.now()*1000) relative to a local origin). Never send absolute nanoseconds as JavaScript numbers. Require safe nonnegative integers for timestamps and counters, signed safe integers for differences. Reject overflow. A microsecond unit does not imply microsecond resolution. Measure quantization, pauses and timer wakeup errors. Envelope ts stays UTC for audit. Keep legacy Play.startAt as Instant for legacy-only operation. Never use Date.now() to fire v2 cues.

For a player request stamped p1 immediately before sending, server receipt s2, server send s3 and player receipt p4 (before application queuing), compute:

```text
r = (p4 - p1) - (s3 - s2)
x = (p1 + p4) / 2
y = (s2 + s3) / 2
offset = y - x = ((s2 - p1) + (s3 - p4)) / 2
S(P) = a * (P - x0) + y0
```

Assume negligible rate error within an exchange. With forward/reverse delays f,g the offset bias is (f−g)/2. A consistently asymmetric path can bias even the minimum RTT sample. Timestamping includes OS and WebSocket queues. No PTP or NTP conformance claim.

**Initial estimator, tune from traces.** At connect collect 30 exchanges 50 ms apart, then one every 2 s while in use, every 10 s idle. Match sequence, connection and epoch, discard duplicates, negative r, reversed local pairs and exchanges over 250 ms. Require ≥10 usable samples. Keep 120 samples at most and at most 120 s of history. Split by 10 s of player time, retain lowest RTT quintile per bucket (round up, minimum one). Bootstrap a=1, x0=latest retained x, y0=x0+median(offset). After ≥5 retained points spanning ≥30 s use equal-weight centered least squares, x0=mean(x), y0=mean(y), a=sum((x−x0)(y−y0))/sum((x−x0)^2). Reject degenerate fits and |a−1|>500 ppm, rebootstrap. Monitor offset steps on all low-delay samples. A >10 ms innovation on three consecutive low-delay samples invalidates the fit. Invalidate immediately on suspension, monotonic discontinuity, epoch change or reconnect.

Report operational uncertainty U = p95(abs(y−S(x))) + p95(r)/2 + measured combined timestamp quantization + 0.0005 * ageUs using retained samples and age since last retained point. This is a conservative engineering indicator, not a statistical confidence bound. Refresh with a new burst before strict arm if age >5 s or U>5 ms. If still unhealthy refuse. Keep all-trip p99 RTT separately for delivery budgeting. Never extrapolate through sleep.

## 2. Deadline and media timeline

D_i is the nonnegative relative advance from [optical calibration](optics.md), zero in uncalibrated experiments. Target T is a shared logical epoch. Relative calibration leaves an unknown common physical delay. Store the calibration revision with the execution.

```text
fireServer_i = T - D_i
firePlayer_i = x0_i + (T - D_i - y0_i) / a_i
positionMs(S) = anchorMs + rate * (S - anchorUs) / 1000
```

Use rate 0 while paused, 1 for normal running. Only evaluate after the anchor, clamp to known duration. For a local decoder advanced by D_i compare its position at sample P against positionMs(S(P)+D_i). A follower joining at Tjoin loads positionMs(Tjoin) and applies its own advance exactly once. Keep position across pauses and reanchor on seek. For scheduled pause/resume/seek use action-specific calibration if available. Measure each action separately.

Select T **after** all participating READYs. Let B=max(20 ms, p99 full RTT + p99 local wakeup lateness + U) over participants, with a 100 ms floor for B before reliable history. Let F=T−max(D). Start with T=now+max(300 ms, max(D)+3B+10 ms). Require all ARMED by F−2B, server sends COMMIT immediately by that cutoff, receiver must accept by F−B. This leaves a guard before the earliest local fire. Freeze mapping and deadline at ARM, reject if its uncertainty at fire exceeds policy. Recalculate when rearming under a new ID. Timers can wake early, so recheck monotonic time. Keep JS responsive, use an early coarse timeout and bounded final timer, no spin loop. A late wake after valid commit fires immediately within 20 ms, reports lateness, otherwise fails and requests recovery. Optimize manual slide lead only after measuring all cutoffs.

## 3. Negotiation and messages

Preserve [Envelope](../../protocol/src/main/java/webpresenter/protocol/Envelope.java) and existing HELLO/pairing. Add optional HELLO.features string list, absent means legacy. New server advertises CONFIG.features including `sync-v2` and serverEpoch only after approval and a matching offer. Preserve the existing protocolVersion until separately negotiated. Never send new types without mutual opt-in. Legacy receivers stay on the old global mode or an explicitly separate independent legacy timeline. A required legacy player blocks strict operation. Emit no duplicate legacy PLAY for v2.

Fields below are mandatory unless marked ?. Validate presence before Java primitive defaulting. All payloads carry serverEpoch except HELLO. Bind identities to authenticated connection, never trust supplied device IDs. A run key K contains serverEpoch, timelineId, executionId (UUIDs) and generation (strictly increasing integer per timeline). Use a fresh executionId for every attempt including the same item. id in the envelope identifies a message. Idempotence uses K and operation, plus sequence where specified.

| Direction | Type | Payload in addition to epoch or K |
| --- | --- | --- |
| P→S | SYNC_REQUEST | seq, p1Us |
| S→P | SYNC_RESPONSE | seq, p1Us, s2Us, s3Us |
| P→S | SYNC_STATUS | seq, ageUs, rttP99Us, uUs, ratePpm, wakeP99Us, sampleCount, healthy |
| S→P | LOAD | K, eventId, itemId, planRevision, viewDigest, action, positionMs, slide?, transition, muted |
| P→S | READY | K, viewDigest, preparedPositionMs, engine, readinessKind |
| S→P | ARM | K, targetUs, advanceUs, commitByUs, calibrationRevision |
| P→S | ARMED | K, targetUs, localFireUs, uUs |
| S→P | COMMIT | K, targetUs |
| S→P | CANCEL | K, reason |
| P→S | STARTED | K, localCallUs, mappedCallUs, lateUs, observationKind, firstProgressUs? |
| P→S | REPORT | K, seq, sampledServerUs, positionMs, status, slide?, detailCode? |
| P→S | FAILED | K, phase, code, retryable |

Extend PREPARE with planRevision and per-view SHA-256 digest of server-issued immutable plan bytes excluding expiring URLs, or an opaque server-issued digest echoed by the receiver. Verify asset bytes independently by MediaRef.sha256. Use existing item, transition and playback status semantics. LOAD actions PLAY, PAUSE, RESUME, SEEK, SHOW_SLIDE, REST. Non-play operations stage a change to the current transport without applying it. For a pending change retain the running execution until fire, then atomically replace it. Only the current run can advance content. Superseding a pending operation cancels it. Do not interrupt an active decoder for speculative preparation. If resources conflict, refuse with BUSY or use an operator-approved gap.

Example ARM, microseconds relative to epoch:

```json
{
  "type": "ARM",
  "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "ts": "2026-12-18T22:30:00Z",
  "payload": {
    "serverEpoch": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "timelineId": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "executionId": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    "generation": 17,
    "targetUs": 10000000,
    "advanceUs": 24000,
    "commitByUs": 9876000,
    "calibrationRevision": 3
  }
}
```

## 4. Barrier and faults

1. Resolve required set, snapshot versions and verify cache. STRICT requires all required devices online, compatible and healthy. BEST_EFFORT discloses excluded devices to the operator before arming. Freeze participants. Wait up to 5 s for LOAD acknowledgments, configurable. READY means the matching decoder, seek and mute or the rendered hidden view are prepared. No visible side effects. Mismatch, timeout or lost participant cancels the attempt before commit.
2. ARM only records a deadline. COMMIT authorizes it. Reject late, unknown, conflicting, out-of-order or stale commands. Repeated identical requests return the prior acknowledgment without replay. Keep highest generation and terminal markers per session. Uncommitted arms expire automatically. Cancellation removes timers and invalidates asynchronous callbacks by key. A pre-commit disconnect discards the arm.
3. A valid committed player fires locally even if the socket then drops, unless explicitly stopped or suspended. A server that sent any COMMIT cannot promise rollback. Missing STARTED at T+500 ms marks a partial failure. Alert, preserve the audio leader, and offer resync or emergency rest. Do not retry PLAY blindly. After disconnect finish the current authorized item, then rest. Reconnect requires a new clock model and admission. REVOKED clears credentials and outstanding operations immediately.
4. STARTED with observationKind CALL means API invocation only. A PLAYING callback or first media position is diagnostic. Neither proves visible onset. REPORT every second while running and on transitions. Reject non-increasing sequences, stale epochs and old sockets. Compute position error at sample time, never at server receipt. Ignore errors within max(15 ms, twice measurement uncertainty including position quantization). After three consecutive larger same-sign errors, alert. Above 40 ms allow bounded rate trim only on a qualified silent receiver (positive error slows it), with hysteresis and restoration to 1x. Above 100 ms schedule a safe rejoin at a content boundary. Above 500 ms flag degraded. Never auto-seek the live PA. Disable correction on coarse or unsupported APIs. Log decisions with K and clock age.
