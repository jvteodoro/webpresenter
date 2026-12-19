# Output ownership and routing

[Specification index](README.md) · WP-OUT · applies after opt-in

## Integration points

- [LiveService](../../server/src/main/java/webpresenter/server/live/LiveService.java) holds one index, slide, status and itemStartedAt. It broadcasts play, pause, resume, seek, slide and rest. The reconnect path already sends to one device. A matching ENDED can currently advance to narration. Refactor decisions into a pure reducer before enabling multiple outputs.
- [LiveController](../../server/src/main/java/webpresenter/server/live/LiveController.java) and [web live model](../../web/src/app/core/live/live.ts) keep their current DTOs for legacy deployments. Preserve authorization on REST and SSE, device token checks and revocation on the socket. Use the devices module's Players facade for directed delivery. Never read its private entities from live.
- [Message](../../protocol/src/main/java/webpresenter/protocol/Message.java) already defines Config, Prepare, PlanItem, SongContent, ShowSlide, Mixer and Seek. Extend [MessageType](../../protocol/src/main/java/webpresenter/protocol/MessageType.java) and codec tests together. A new receiver must reject unsupported execution modes explicitly.

## Persistent configuration and runtime state

Add a forward Flyway migration using the repository's next available version. Keep the feature disabled by default. Store output(id UUID, unique name, profile, version), binding(deviceId unique, outputId, required, role), group_member(groupId, outputId unique) and calibration(id, deviceId, referenceId, fingerprint, advanceUs, uncertaintyUs, evidenceDigest, revision, active). Use application IDs across module boundaries. Enforce referential integrity inside each module. Allow at most one active calibration per fingerprint and reference. Keep revision history and who approved it. Configuration writes use optimistic version checks. Revoke removes the binding, invalidates outstanding sends and never promotes a replacement automatically.

One output has zero or more receivers. One device belongs to at most one output. One output follows one timeline. Independent outputs each own a timeline. Linked outputs share event, item, position, slide and transport but render different views. Mirror uses the same view, subject to privacy rules. Capture immutable membership and configuration revision per execution. Reject membership edits during preparation or active playback until cancellation or explicit detach. Joining requires choosing a leader and re-cueing. Detach copies the current position into a fresh generation. Never replay a previous independent cursor implicitly.

Runtime per timeline: eventId, eventRevision, timelineId, generation, version, ownerDeviceId, itemId, index, slide, mediaAnchorMs, sessionAnchorUs, transport, pendingExecution, lastAppliedExecution. Keep the current event global. Track reports by (session, execution, device, connection generation). Use a single writer per timeline and consistent ordering for multi-timeline transactions. Dispatch after state commit via an ordered outbox or queue. No I/O inside reducer locks. Failed dispatch becomes a visible execution failure. Restart creates a fresh server epoch and returns outputs to rest.

## Command boundary

Proposed `POST /api/live/v2/commands` with the existing live command permissions. Generate UUIDs per operation. Example for an already independent stage:

```json
{
  "commandId": "11111111-1111-4111-8111-111111111111",
  "targetOutputIds": ["22222222-2222-4222-8222-222222222222"],
  "expectedVersion": 42,
  "action": "PLAY",
  "itemId": "33333333-3333-4333-8333-333333333333",
  "policy": "STRICT"
}
```

- One command targets exactly one full timeline. Reject empty, duplicate, unknown or partial linked targets. Provide explicit LINK, DETACH and emergency REST_ALL operations with separate audit entries. A legacy command in multi-output mode fails closed with 409. Never silently infer all outputs.
- Accept existing actions including slide and seek with their current argument validation. Require matching event and version. Return 202 with execution ID and next version, 400 malformed, 403 unauthorized, 409 stale/conflicting, 422 incompatible. Cache command ID, principal, request digest and result for the server session with bounded TTL of 10 minutes. Same request returns the original result before version checks. Changed payload using that ID conflicts. After TTL version guards still apply.
- `GET /api/live/v2/stream` emits role-filtered full snapshots with epoch and increasing revision. On gaps fetch `GET /api/live/v2`. Show intended and reported state separately. Keyboard targets the visibly selected timeline only. Expose “Vincular”, “Desvincular”, “Somente louvor”, “Descanso geral”, required/offline devices, clock quality, decoder state and the reason a start was refused. Require explicit confirmation to exclude a failed required receiver. Log the operator and effective participants.
- Only administrator/AV configuration roles can assign devices or approve calibration. Do not embed device tokens, credentials or presigned URLs in state, audit or exported measurements.

## Rendering and transport invariants

1. Compile views on the server **before PREPARE**. Audience gets public lyrics and allowed backgrounds. Stage may get current/next lines, section cues, timer and explicit private instructions. Populate from the song sequence and timing already in [songs](../songs.md). Chords require a later data extension. No stage-only data in public manifests, fallback slides, logs or SSE. On reassignment drop old cached plans and purge private data before accepting a public role.
2. Select one audio owner for the PA across the deployment. Route stems, mixer, timer sounds, background music and ducking only there. Visual receivers must be silent even for embedded video audio. If mute cannot be verified, require a silent rendition or fail capability checks. Preserve the cue timeline when stripping song audio. Keep the existing distinction between a manual slide and a timed seek.
3. Select one completion authority per linked run, normally its audio owner for timed audio, otherwise the designated primary video. Ignore stale, duplicate and follower ENDED, slide and position reports for progression. On owner loss freeze automated progression and alert. Do not let the freshest arbitrary report steer playback. Only one transition to the following narration and one application of the existing 1500 ms next guard. Untimed slides require operator input.
4. Reorder preserves active item identity. Removing or replacing active content invalidates affected generations and returns affected timelines to rest. Changes to a staged plan revoke readiness. A changed current event invalidates all timelines. Pause freezes media position, resume reanchors it, seek updates slide and cues, rest clears pending timers. Apply timed controls through [the same scheduler](protocol.md). Emergency rest is immediate and scoped, supersedes any pending execution and must not wait for quorum.
5. Reconnection gets its own authorized view, a new connection generation and a fresh snapshot. Join at predicted future position only if seek is supported and content is prepared. A paused join stays paused. Otherwise show rest and expose “Aguardando próxima entrada”. Never rewind the group for one TV.
