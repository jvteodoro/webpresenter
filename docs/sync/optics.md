# Differential optical calibration with two photodiodes and one ESP32

[Specification index](README.md) · WP-OPT · [R5–R6 and H1–H2](references.md)

## Measurand and limits

For the same numbered stimulus k, measure Δ = t_B − t_A in microseconds at the rising 50% luminance crossing in matching screen regions. Positive means B is late. Use one timebase. This includes software dispatch, decoding, composition, scanout and pixel response at the selected point. It cannot separate those terms, recover absolute command-to-photon time or verify sound. For absolute measurements add an independently characterized hardware trigger recorded by the same counter. A USB message from Java cannot serve as that trigger. Audio needs a separate properly isolated line or acoustic measurement, with propagation distance documented.

## Bench design

| Quantity | Element | Requirement before use |
| --- | --- | --- |
| 1 | ESP32 with ESP-IDF MCPWM capture | Two capture inputs on one capture timer. Pin target, board and IDF version. Check GPIO conflicts and timer capabilities |
| 2 | Matched silicon photodiodes, e.g. BPW34 candidates | Same housing, aperture, mounting and spectral response |
| 2 | Transimpedance stages with feedback Rf and Cf | Stable at actual input capacitance, linear black-to-white range, no clipping |
| 2 | Comparator channels with adjustable threshold and hysteresis | Matched, clean 3.3 V logic compatible with chosen inputs |
| 1 | Common optical flash source and splitter or diffuser | Simultaneous illumination for differential channel test |
| 1 | Scope or characterized acquisition instrument | Check overload, bandwidth, ripple, propagation delay, threshold and edge quality |

Keep electronics external to TVs. Use isolated low-voltage supplies, no connections to television internals or mains, no pressure on panels. Check supply, common-mode range and absolute limits against selected parts before wiring. Put amplification near each diode. For long runs use characterized differential links and receivers with verified logic levels. Measure cable and front-end skew in the final arrangement. Two disconnected ESP32 clocks invalidate this method.

For photocurrent swing ΔI choose a tentative Rf = desired voltage swing / ΔI with headroom at both rails. Check Vout ≈ Vbias ± I·Rf. Choose Cf from detector, cable, op-amp input capacitance and gain-bandwidth per H2. The feedback pole 1/(2πRfCf) alone does not prove stability. Measure step response and settling on both channels. Document schematic, actual values, photos without identifiers, threshold settings and scope traces. This specification is a bench design, not a validated PCB.

Measure dark and bright plateaus per channel through the actual conditioning. Set the **rising** trip point to Vdark + 0.5(Vbright−Vdark), accounting for polarity and hysteresis. Check 40% and 60% sensitivity. Verify edge direction with a scope. Backlight PWM, local dimming and overdrive can yield multiple crossings. If plateaus overlap or ripple causes spurious crossings, reject the setup, match and characterize filtering or acquire the analog waveform instead. Keep both raw and rejected events.

## Firmware contract

Use ESP-IDF capture timer and two channels attached to that same handle. Read actual frequency via mcpwm_capture_timer_get_resolution and verify counter width W. On classic ESP32 the capture clock can depend on APB. Hold it stable and verify with a known pulse interval. Use hardware-latched event cap_value. Timestamping ISR entry, polling GPIO and timestamping USB arrival are inadmissible. ISR pushes (channel, edge, ticks, sequence) to a preallocated queue. A task handles serial output, pairing and overflow flags. No heap allocation or printing in ISR.

For a paired trial whose true difference is smaller than half the wrap period:

```text
M = 2^W
d = ((ticksB - ticksA + M/2) mod M) - M/2
deltaUs = 1e6 * d / measuredHz
```

Use mathematical nonnegative modulo in a wider type. Test W=32, A=4294967290, B=4 → +10 ticks, reversed → −10. A timeout longer than half a wrap requires explicit epoch extension. Arm one trial at a time with server executionId and ordinal, wait for acknowledgment before scheduling, and close after the event. Pair by ordinal and valid window, never nearest edge across trials. Missing, ambiguous or extra edges, overflow, stale trial, saturation and a timeout must generate a reason-coded invalid record. Do not silently shift all following pairs.

Minimum CSV header, one row per attempted stimulus including failures:

```csv
runId,executionId,trial,condition,deviceA,deviceB,sensorA,sensorB,hz,width,ticksA,ticksB,valid,reason,deltaUs,biasUs,correctedUs,advanceAUs,advanceBUs
```

Store raw edges separately with sequence and edge. Blank unavailable fields. A JSON sidecar maps pseudonyms to model/firmware, app build, media digest, codec, resolution, refresh, normalized patch position, picture mode, brightness, transition, temperature/warmup, threshold, filter, cable length, calibration revision, random seed and clock diagnostics. Hash and retain raw data before analysis.

## Reproducible procedure

1. Bench test both channels first with a common electrical pulse, then simultaneous light. Acquire ≥100 pairs per test. Record median channel bias b = median(t_channel2 − t_channel1), spread, misses and sensitivity to illumination. Repeat after the session. Investigate drifting bias. Target residual p95 ≤1 ms on the common-light test. Otherwise do not use the rig for a one-frame claim.
2. Run unattended bench tests away from an audience, with opaque hoods and small patches. Warm both panels for 20 minutes. Document measured refresh and disable variable picture processing where permitted. Place sensors at the same normalized center and scanline. Keep a static surround. Randomize dark intervals 1.5–3 s and hold bright ≥500 ms. Use a numbered transition in the actual rendering path. For video use identical encoded marker frames with known presentation timestamps. For slides use the real DOM transition. Test cuts, fades, seek, cold and warm starts separately. A 50% fade crossing is not first light.
3. With advances zero, collect ≥100 attempts per profile. Keep labels A and B attached to TVs. With channel 1 on A and 2 on B, corrected Δ = raw Δ − b. Swap complete sensor chains for another ≥100 attempts, keeping ticksA and ticksB mapped by TV. Now corrected Δ = raw Δ + b. Compare corrected medians and check (medianNormalRaw + medianSwappedRaw)/2. If disagreement exceeds combined uncertainty investigate mounting, threshold and panel changes.
4. Estimate δ as median of pooled valid corrected trials in the calibration split. For two devices set D_A=max(0,−δ), D_B=max(0,δ). More generally measure offsets δ_i against one common reference, δ_ref=0, then D_i=δ_i−min(δ). Positive advances mean **earlier** calls. Example: raw B−A=+25 ms and b=+1 ms gives D_B=24 ms, D_A=0. If applying another iteration, add the measured residual to previous relative advances and normalize again. Never subtract a bias twice.
5. Freeze the revision. Validate on independent trials after restart, without tuning on them. Interleave uncompensated and compensated blocks in randomized order. Repeat in a second session and on both wired and Wi-Fi paths if both are claimed. Use [release gates](verification.md). Save a failed result as a failed result. Recalibrate after firmware, backend, picture mode, transition, timing path, display or reference changes. A profile valid for one codec or resolution is not automatically transferable.

## Uncertainty and drift

Report signed median, MAD, p95/p99 and max of absolute corrected skew, invalid fraction by reason, start failures and chronological plots. Use nearest-rank percentiles. Include counter quantization (pair error ≤ one tick for ideal latching), measured clock-scale error times interval, residual channel offset, threshold sensitivity, mounting variation and between-session shift. Report a conservative sum of bounded components separately from random spread. A bootstrap interval on the median does not bound individual frames. If estimating intervals, resample whole independent runs or blocks and disclose block size and seed. Do not claim a confidence level from two sessions.

For a 30-minute run encode a distinguishable marker every 10 s. Fit corrected skew versus elapsed seconds in each continuous segment. A slope of 1 microsecond/second equals 1 ppm. Report slope, max excursion, correction actions and gaps separately. Repeating a start test cannot establish sustained alignment.
