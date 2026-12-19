# Synchronized outputs and Samsung TV player

Engineering specification WP-SYNC 1.0 · proposed extension to baseline [bf8de27](https://github.com/jvteodoro/webpresenter/commit/bf8de27f9f49fa2566dc5e04994bf0c321ed6832). No TV or optical measurements have been made as part of this design. MUST denotes a conformance requirement for the indicated milestone. Numeric defaults are local engineering hypotheses. Record deviations and evidence in a decision log.

## Start here

One operator runs one event on the venue LAN. Congregação shows public text, Louvor can see the next verse and private directions, and a single desktop feeds the sound desk. An operator can put the audience at rest while the stage rehearses. A linked cue can present different assets at a common target time. The primary observable is the **difference in physical light onset**, measured at corresponding points on panels. A WebSocket acknowledgment measures a different event.

1. [Architecture and output ownership](outputs.md) defines invariants, migration and API.
2. [Clock model and playback protocol](protocol.md) specifies calculations, scheduling, recovery and wire examples.
3. [TV qualification](tizen.md) is the first executable experiment.
4. [Optical bench](optics.md) specifies ESP32 acquisition, estimator and uncertainty.
5. [Implementation and verification](verification.md) assigns slices, falsification tests and release criteria.
6. [Evidence map](references.md) separates research findings, platform contracts and project decisions.

### Scope and decision record

| Decision | Reason | Revisit when |
| --- | --- | --- |
| ADR-01 Keep LAN WebSocket control and local playback | Existing pairing, manifests and verified files remove transfers from the start path | P99 command delay exceeds the interaction budget after prioritizing control traffic |
| ADR-02 Use server session time and local deadlines | A wall clock step or uneven message arrival should not move a committed start | A platform exposes hardware timing with demonstrably lower jitter |
| ADR-03 Prepare before authorization | A hash match tells us nothing about decoder readiness | Only change after measuring a different preparation strategy |
| ADR-04 Central output ownership, one audio route | Avoid competing timers, double audio and two players advancing the script | Explicit multichannel audio design |
| ADR-05 One counter, two light channels | Relative skew is identifiable without synchronizing a microcontroller to Java | Absolute audiovisual calibration needs another reference |
| ADR-06 Opt in per deployment | Protect the current live path during qualification | All release gates pass for the declared device matrix |

No hard real-time guarantee, panel genlock, sample-accurate audio across TVs, store publication, unattended kiosk startup or independent simultaneous event catalogs in this revision. A strict start requires readiness and bounded scheduling uncertainty. A partition after authorization can still split the group. Never advertise zero skew or atomic presentation.

### Baseline to preserve

Read [architecture](../architecture.md), [roadmap](../roadmap.md), [songs](../songs.md) and [deployment](../deployment.md). The [original MVP](../mvp.md) is historical. In particular the merged code already includes timed song slides, clock/timer items, scripts, mixer commands and backgrounds. Run the existing suite before changing behavior. Keep the operator UI in Portuguese. Do not infer release readiness from this document.
