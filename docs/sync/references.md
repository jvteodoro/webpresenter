# Evidence map and reading order

[Specification index](README.md) · reviewed 2026-12-18. The references motivate the engineering choices. None establishes a measured result for this venue, its TCP stack or its panels.

## Academic sources

| ID | Publication | Use and boundary |
| --- | --- | --- |
| R1 | Flaviu Cristian (1989). [Probabilistic clock synchronization](https://doi.org/10.1007/BF01784024). Distributed Computing 3, 146–158. | Repeated exchanges and delay-dependent confidence. Low latency improves the opportunity for a good estimate. Path symmetry must still be tested. |
| R2 | Miklós Maróti, Branislav Kusy, Gyula Simon, Ákos Lédeczi (2004). [The Flooding Time Synchronization Protocol](https://doi.org/10.1145/1031495.1031501). SenSys '04. [Author PDF](https://www.math.u-szeged.hu/~mmaroti/pdf/2004%20Multi-hop%20time%20synchronization.pdf). | Regression for clock skew and the importance of timestamp placement. Their low-level radio timestamp precision cannot be transferred to JavaScript. |
| R3 | Dimitris Kanellopoulos (2019). [Inter-destination Multimedia Synchronization: A Contemporary Survey](https://doi.org/10.36244/ICJ.2019.1.2). Infocommunications Journal 11(1). [Abstract](https://www.infocommunications.hu/2019_1_2). | Frames the inter-destination problem and the distinction between synchronization within a receiver and across receivers. Motivates a common playout timeline with receiver feedback. |
| R4 | Jim Gray and Leslie Lamport (2006). [Consensus on Transaction Commit](https://doi.org/10.1145/1132863.1132867). ACM TODS 31(1), 133–160. [Author page](https://www.microsoft.com/en-us/research/publication/consensus-on-transaction-commit/). | Failure model of coordinated commit. Our deadline barrier has no replicated consensus, durable atomic commit or rollback of emitted light. Test coordinator loss and partial delivery. |
| R5 | Patrick Stadler, Andreas Schmid, Raphael Wimmer (2020). [DispLagBox: Simple and Replicable High-Precision Measurements of Display Latency](https://doi.org/10.1145/3404983.3410015). Mensch und Computer. [Paper](https://epub.uni-regensburg.de/43695/1/DispLagBox%20%28Stadler%20et%20al.%2C%202020%29.pdf). | Photodiode detection and repeatable display-lag experiments. WP-OPT replaces the source reference with another display and therefore measures differential onset. |
| R6 | Tobias Elze and Thomas G. Tanner (2009). [Liquid crystal display response time estimation for medical applications](https://doi.org/10.1118/1.3238154). Medical Physics 36(11), 4984–4990. [PubMed](https://pubmed.ncbi.nlm.nih.gov/19994507/). | Backlight modulation can confound a threshold. Inspect raw waveforms and vary thresholds before trusting a comparator. The proposed bench does not implement the paper's full signal separation. |

## Standards and platform contracts

- N1 · Mills et al. [RFC 5905, section 8](https://www.rfc-editor.org/rfc/rfc5905.html#section-8). Four timestamps, offset and round-trip delay. The WebSocket exchange borrows the equations only.
- N2 · van Brandenburg et al. [RFC 7272](https://www.rfc-editor.org/rfc/rfc7272.html). Inter-destination synchronization and playout reporting in RTCP. Conceptual comparison for a local-file receiver. No RTCP dependency.
- H1 · Espressif [ESP-IDF 5.3, ESP32 MCPWM](https://docs.espressif.com/projects/esp-idf/en/v5.3/esp32/api-reference/peripherals/mcpwm.html). Capture timer, channels, event data and resolution. Reconfirm for the selected silicon and SDK.
- H2 · Texas Instruments [Compensate Transimpedance Amplifiers Intuitively, SBOA055A](https://www.ti.com/lit/an/sboa055a/sboa055a.pdf). Feedback stability and input capacitance. Validate actual components on the bench.
- S1 · Samsung [TV model groups](https://developer.samsung.com/smarttv/develop/specifications/tv-model-groups.html) and [web engines](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html). Baseline build target, subject to firmware.
- S2 · Samsung [Testing on TV](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html). LAN development procedure.
- S3 · Samsung [Creating certificates](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/creating-certificates.html). Signing and device authorization. Recheck distribution terms before permanent use.
- S4 · Samsung [AVPlay API](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html). State preconditions, prepareAsync and callbacks.
- S5 · Samsung [Managing file operations](https://developer.samsung.com/smarttv/develop/guides/data-handling/managing-file-operations.html). Storage paths and privileges. File access alone does not prove decoder access.
- S6 · Samsung [Application installation FAQ](https://developer.samsung.com/smarttv/develop/faq/application-installation.html). WGT installation constraints.

## Local hypotheses to challenge

The 300 ms lead originates in LiveService. The 20% filter, rate limits, uncertainty formula, readiness policy, 50% threshold, sample counts, optical tolerances, guard times and release thresholds are project proposals. Compare alternative settings on calibration data, lock choices before validation and report negative results. Treat platform manuals as changing contracts and cite the tested version in each run.
