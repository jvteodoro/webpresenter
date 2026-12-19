# Roadmap after the MVP

Design and phases for the second round of features: library v2, ingestion pipeline (YouTube,
Demucs) with a job queue, background music with a mixer, operation and administration modes,
calendar and liturgy templates, clock and timer.

## 1. Library v2

### Concepts

| Concept | What it is | Examples |
|---|---|---|
| **Album** | An ordered, named set of songs with a cover. Imported (LouvorJA) or created by people. | "Hinário Adventista", "CD Jovem 2012" |
| **Playlist** | An ordered list of songs and library media made by people, for events or as background music. | "Ofertório", "Música ambiente - recepção" |
| **Song** | As in `songs.md`. A song not in any album is a *loose song*. | |
| **Background music** (fundo musical) | Library audio meant to play softly when nothing else sounds. | instrumental piano |
| **Sound effect** | Short library audio used by timers and cues. | bell, chime |

Albums are the current song *collections*, extended with a cover, a description and an owner
(`IMPORT` or `MANUAL`). The LouvorJA album covers (`media/covers/*.bmp`) are imported as library
images. Library media gains two purposes: `BACKGROUND_MUSIC` and `SOUND_EFFECT`.

### Library page sections

Álbuns (cover grid → album page with tracks) · Playlists · Músicas avulsas · Fundos musicais ·
Efeitos sonoros · Mídia (today's general media).

As implemented (phase A):

- Albums are grouped in the grid by their group (LouvorJA category, or one typed by people).
  Imported albums keep their tracks and numbers (hymnal numbers); people can change their name,
  description and cover. Albums made by people have their tracks added, reordered and removed.
- Covers are library images with purpose `COVER`; a cover in use cannot be deleted.
- Playlists hold songs (with the recording to play; songs without audio are refused) and library
  audio/video; worship leaders, AV technicians and admins edit them.
- `GET /api/media?purpose=A,B` lists several purposes; uploads take a `purpose`.
- The LouvorJA import tool converts the album covers (BMP → JPEG) and sets them
  (`--covers-only` applies only that step).

## 2. Ingestion and processing pipeline

### Job queue

Every long task is a **job** stored by the server (`QUEUED`, `RUNNING`, `DONE`, `FAILED`,
`CANCELLED`, with progress 0–100 and a message), executed by **Python workers** through
**RabbitMQ**, as planned in `architecture.md`.

```
web ──REST──▶ server ──job message──▶ RabbitMQ ──▶ worker (yt-dlp, ffmpeg, Demucs)
  ▲             │  ▲                                  │
  └──SSE────────┘  └──────progress / result───────────┘  files: S3 (SeaweedFS)
```

- Workers download inputs from S3 (presigned URL), write outputs to S3 (presigned upload) and
  report progress and results through RabbitMQ; the server registers results in the library.
- A **Jobs** page (and a badge in the header) shows the queue with live progress; jobs can be
  cancelled and failed ones retried.

### First job types

| Job | Input | Output |
|---|---|---|
| `YOUTUBE_IMPORT` | URL, target (media, background music, sound effect, new song), audio-only or video | library asset (and song with a SUNG recording when target is a song) |
| `SEPARATE_PLAYBACK` | a song's SUNG recording | a PLAYBACK recording (`source=PIPELINE`) made with Demucs (vocals removed), timing copied from the sung recording |

Later job types (see `songs.md`): transcription, lyrics alignment, segmentation.

Demucs runs on CPU by default (several minutes per song); a GPU, when present, is used
automatically. Workers run as their own container in the production stack.

Real runs (development machine, CPU): a 3 h YouTube audio downloaded and registered in about
50 s; a 3:14 song separated in 3:49. torchaudio's sox backend crashes (segmentation fault) when
saving on some systems, so the worker runs Demucs through `webpresenter_worker.demucs_runner`,
which makes torchaudio save with soundfile. yt-dlp needs a JavaScript runtime (Node 20+) for
YouTube: the image uses Debian trixie's Node.js.

As implemented (phase B): module `jobs` (table `job`, REST under `/api/jobs`, SSE stream
`/api/jobs/stream`), message protocol in `worker/README.md`. The server stays healthy without
RabbitMQ (jobs then fail at once with a clear message and can be retried). Results are uploaded by
the worker to a staging key through a presigned PUT and registered by the server through the
library (`MediaImporter`) and songs (`SongPipeline`). The web app has the queue page (`/fila`,
badge with active jobs), "Importar do YouTube" in the library sections and the queue, and
"Gerar playback sem voz" on song recordings with vocals.

## 3. Background music and mixer

### Resolution

Background music plays when nothing else produces sound: rest screen, text slides, images, songs
without audio, clock and timer items. The source can be **one track or a playlist** (looped,
optionally shuffled). The effective source for the item on screen is the first defined of:

1. the **item**'s background music (or "silence"),
2. its **scene**'s,
3. the **event**'s,
4. the **platform default** (system settings).

A **scene** is a named group of consecutive event items ("Escola Sabatina", "Culto Divino"),
also used by the timer (scene end time) and the operation view.

### Mixing on the player

- A third playback engine on the player plays background music. When an item with its own sound
  starts (video, audio, song with audio), background music **fades out** (or ducks to a low
  level, configurable); when it ends, background music **fades back in**.
- **System settings**: fade-in and fade-out durations, duck level, and the mixer defaults.
- **Mixer**: separate volume channels — *media* (videos, audio, songs), *background music*,
  *effects* (timer signals) and *master* — set per platform and adjustable live in operation
  mode; changes reach players immediately.

As implemented (phase C):

- Scenes are `SCENE` marker items in the event's list (name, optional start/end time, background
  music); the items after a marker belong to it until the next one. Markers are not presented:
  the plan given to players and to the live state leaves them out, and each item carries its
  scene. The live page groups items under their scene.
- `BackgroundSource` (module `playlists`): `PLAYLIST`, `MEDIA` or `SILENCE`; null inherits.
  Planning resolves item → scene → event; devices completes it with the platform default
  (module `settings`) and expands it into tracks (`BackgroundMusic` in `PREPARE`: a key, the
  tracks, shuffle). `PREPARE.rest` is the rest screen's (event → platform).
- `MIXER` message (levels, fades, duck percent) after `HELLO`/approval and on every change.
  Settings page (`/configuracoes`) for admins and AV technicians; live faders (operation mode)
  also for worship leaders.
- Player: an audio-only mpv plays the background in a loop; the same key on the next item keeps
  it going; another key fades out, then in; items with sound duck it (or pause it at 0 %); the
  media channel scales the item engine. mpv's volume is perceptual (cubic), so levels behave like
  faders on a desk. Verified on a real player: plays at rest, pauses during an audio item and
  returns with a fade, continues across slides with the same source, stops for silence.
- Older players ignore `MIXER` and the new fields (no background music until updated).

## 4. Operation and administration modes

- **Operation mode**: for use during the event. Live control first (big controls, current/next,
  scene and item list, timer, mixer faders, quick background music change). Default for worship
  leaders and musicians.
- **Administration mode**: events, calendar, liturgy, songs, library, jobs, devices, settings.
  Default for admins and AV technicians.
- A mode switch in the header; the mode decides navigation and the start page. The default
  follows the roles (admins and AV technicians: administration; others: operation) and the
  choice is remembered per browser. Permissions do not depend on the mode.

## 5. Calendar and liturgy

- **Calendar**: month/week view of events. Weekdays with a liturgy template show the expected
  event even before it is created.
- **Liturgy templates**: an ordered list of **slots**, grouped in scenes, assigned to weekdays
  (e.g. Saturday). A slot is either **fixed** (always the same content: "Informativo Mundial das
  Missões" video, "Oração" slide) or **variable** (a kind and a label: "Hino escola sabatina 1",
  to be chosen each week). Scenes carry their planned times (Escola Sabatina 9:30–10:10).
- **Event from a template**: opening a date creates the event from the template: fixed slots
  filled, variable slots empty and highlighted. The event is *ready* when every variable slot is
  filled. Later template changes do not alter existing events.

As implemented (phase E): templates live in the planning module (table `liturgy_template`, the
slots as a JSON array of `ItemSpec`, validated like event items). An event made from a template
keeps `template_id` and `template_date` (at most one per template and date); its variable slots
are `SLOT` items (label and expected kind: song, media, slide or any), not presented, filled in
place with `PUT /api/events/{id}/items/{itemId}/fill`. The calendar (web) expands the templates'
weekdays in the browser's local time and offers "Criar" on days without the event; the start
time is sent as an instant computed in local time.

## 6. Clock and timer

- **Clock**: a full-screen clock, usable as the rest screen (device setting) or as an event item.
- **Timer item**: counts down to a target — the end time of its scene (9:30–10:10 → until 10:10),
  a fixed time, or a duration — and counts up after it. **Signals** at marks (e.g. 5 min left,
  1 min left, end) play a library sound (sound effect or any song/audio) through the *effects*
  channel. Visible on the players' output and in operation mode.

As implemented (phase D): item types `CLOCK` and `TIMER` (label; mode `SCENE_END`, `TIME` or
`DURATION`; up to 10 signals with a library sound). The plan resolves "end of scene" into a
local time; players and browsers compute the target in their own local time (the server may run
in UTC), on the day the item started. Past the target the value turns red and counts up; a
scene without an end time only counts up. Signals already past when the timer starts do not
play. Each player has a second audio-only mpv for effects (master × effects). Devices have a
"clock on the rest screen" option (`Config.restClock`). Verified on a real player: countdown,
signals at the right moments, overtime, full-screen clock with the date, rest-screen clock.

## Phases

Status: phases A to E implemented; phase F (section 7) in progress. Phase B verified with the real worker (YouTube import and Demucs separation).

| Phase | Content |
|---|---|
| **A** | Library v2: albums with imported covers, album creation, playlists, background music and sound effect purposes, library sections. Mode switch (operation/administration) with navigation. Player screen shows its server; approve a player by code. |
| **B** | Job queue (RabbitMQ, jobs API, Jobs page with live progress) and Python worker: YouTube import (yt-dlp) and Demucs playback generation. |
| **C** | Scenes in events; background music resolution (platform, event, scene, item); system settings (fades, duck level); player background engine and mixer channels; live mixer in operation mode. |
| **D** | Clock (rest screen and item) and timer items with signals. |
| **E** | Calendar and liturgy templates; events from templates with fixed and variable slots. |

## 7. Separated tracks, choir voices and the GPU worker (phase F)

The library keeps what processing produces: separating a song recording stores every track, not
only the playback, so the same song serves the service (sung or playback), musicians (without a
given instrument) and choir rehearsal (one voice at a time).

- **Tracks**: recordings of kind `STEM` with the part they hold (`VOCALS`, `DRUMS`, `BASS`,
  `OTHER`; choir voices `SOPRANO`, `ALTO`, `TENOR`, `BASS_VOICE`, `LEAD`, `VOCAL_PERCUSSION`) and
  the recording they came from (`derived_from`, same timeline: the timing is copied and follows
  later lyrics timing). Separation (`SEPARATE_PLAYBACK`) runs Demucs with its four stems and adds
  the playback (their instruments summed). Running it again replaces the earlier tracks and their
  media leave the library. Tracks can also be added by hand under a recording (rehearsal kits).
- **Formats**: tracks of a lossless source (FLAC, WAV, ALAC…) are FLAC; otherwise AAC 160k (the
  source was already lossy; AAC plays in every browser and phone).
- **Track mixer** (song page): the recording's tracks play together outside any event, with mute,
  solo and level per track and quick mixes (all, without voice, only voice, original); the lyrics
  follow the timing. Separated tracks are not offered for presenting.
- **Choir voices** (`SEPARATE_VOICES`, from the vocals track): ACappellaSet's fixed six-output
  HTDemucs (soprano, alto, tenor, bass, vocal percussion, and lead/baritone); voices that are
  silent in the recording give no track. Its code (MIT) is pinned in the worker image; its
  weights (CC BY-NC 4.0: a church's own use, not for sale) are downloaded on first use.
  Chosen by evaluating it against SepACap on a real recording (a soprano and alto duet,
  `worker/tools/evaluate_voices.py`, `deploy/gpu-worker/eval`): SepACap separated slightly more
  cleanly (17 dB reconstruction against 8 dB) but needs more than 4 GB of GPU memory and takes
  about 45 minutes per song on CPU; ACappellaSet takes about 6 minutes on a GTX 1050 Ti. Extra
  voices (tenor, lead) on a duet can be real countermelodies or leakage; listening decides.
- **Jobs with several results**: `outputs` (a presigned upload per name) in the job message and
  `files` in the worker's `DONE` event.
- **GPU worker**: heavy jobs (separation, recognition) have their own queue. A worker on a GPU
  computer (`deploy/gpu-worker`) takes them at once; the CPU worker on the main server only after
  `CPU_HEAVY_JOBS_AFTER` seconds, so it still covers them when the GPU computer is away. Remote
  workers reach RabbitMQ and the media store through a relay listening on the VPN address only.
  Measured: the full separation of a 4:53 song takes 1 min 43 s on a GTX 1050 Ti (Demucs about
  30 s), against about 6 minutes on the server's CPU.

## 8. Event script (cantatas, plays, programs with narration)

Whoever directs the event writes one document, as in a word processor, and the event follows it.

- **Document**: rich text (Tiptap/ProseMirror, kept as JSON in `event_script`, one per event) with
  *cues* between the paragraphs: scene, song, media, background music, sound effect, text slide.
  Notes for the team are part of the document but not narration.
- **Event items**: each save rebuilds the items that come from the script (`ScriptPlan`). The text
  between two cues is an item of type `NARRATION`; headings and notes are not read aloud, and with
  scenes the text before the first one is the cover. Item ids are derived from the cue ids, so
  items survive edits, also during the event. Items added by hand in the event stay after the
  script item they follow; script items are changed only in the script. A cue whose file left the
  library does not block saving: it is shown as missing and gives no item.
- **Saving**: automatic, with an optimistic `version`; on a conflict the person chooses the
  version. What could not be sent is kept in the browser and offered when the page opens again.
- **Exports** (in the browser, from the JSON): PDF (also for printing), Word, HTML, Markdown, text.
- **During the event** (`/eventos/:id/roteiro/ao-vivo`): the document marks what was presented, the
  current part and the next, for everyone signed in, whoever controls the event. When a song or
  media ends and narration follows, the narration starts by itself; a "next" pressed within 1.5 s
  of that is ignored. On screen a narration is a text slide: its scene's title ("Parte 2 — A
  Viagem") over the background image, so players need no update.
- **Who edits**: administrators, AV technicians and worship leaders; musicians read and follow.

Next: real-time co-editing, version history, and views for the other roles (cue sheet for the AV
team, the singers' songs and entrances).

## 9. Synchronized outputs and Samsung TV (proposed)

Follow the [engineering specification](sync/README.md) and [implementation queue](sync/verification.md).
The TV installation, clock accuracy and physical display skew require hardware qualification.
