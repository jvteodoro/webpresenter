package webpresenter.server.planning;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import webpresenter.server.library.MediaCatalog;
import webpresenter.server.library.MediaKind;
import webpresenter.server.songs.SongCatalog;

/** Event planning. Everyone signed in can read; leaders, AV technicians and admins can edit. */
@RestController
@RequestMapping("/api/events")
class EventController {

    private static final String CAN_EDIT = "hasAnyRole('ADMIN', 'AV_TECHNICIAN', 'WORSHIP_LEADER')";

    private final PlanningService planning;
    private final EventScriptRepository scripts;
    private final MediaCatalog catalog;
    private final SongCatalog songs;
    private final webpresenter.server.playlists.PlaylistCatalog playlists;

    EventController(PlanningService planning, MediaCatalog catalog, SongCatalog songs,
            webpresenter.server.playlists.PlaylistCatalog playlists, EventScriptRepository scripts) {
        this.scripts = scripts;
        this.planning = planning;
        this.catalog = catalog;
        this.songs = songs;
        this.playlists = playlists;
    }

    @GetMapping
    List<EventSummary> list() {
        var withScript = scripts.findAllEventIds();
        return planning.list().stream().map(e -> EventSummary.of(e, withScript.contains(e.id()))).toList();
    }

    @PostMapping
    @PreAuthorize(CAN_EDIT)
    ResponseEntity<EventDetail> create(@Valid @RequestBody EventRequest request, Authentication user) {
        PlannedEvent event = planning.create(request.title(), request.startsAt(), user.getName());
        return ResponseEntity.created(URI.create("/api/events/" + event.id())).body(detail(event));
    }

    @GetMapping("/{id}")
    EventDetail get(@PathVariable UUID id) {
        return detail(planning.get(id));
    }

    @PutMapping("/{id}")
    @PreAuthorize(CAN_EDIT)
    EventDetail update(@PathVariable UUID id, @Valid @RequestBody EventRequest request) {
        return detail(planning.update(id, request.title(), request.startsAt()));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize(CAN_EDIT)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable UUID id) {
        planning.delete(id);
    }

    @PostMapping("/{id}/items")
    @PreAuthorize(CAN_EDIT)
    EventDetail addItem(@PathVariable UUID id, @Valid @RequestBody NewItemRequest request) {
        return detail(switch (request.type()) {
            case MEDIA -> {
                if (request.mediaId() == null) {
                    throw new PlanningService.InvalidRequestException("mediaId is required for media items");
                }
                yield planning.addMedia(id, request.mediaId(), request.position());
            }
            case SLIDE -> {
                if (request.slideTitle() == null || request.slideTitle().isBlank()) {
                    throw new PlanningService.InvalidRequestException("slideTitle is required for text slides");
                }
                yield planning.addSlide(id, request.slideTitle(), request.slideBody(), request.position());
            }
            case SONG -> {
                if (request.songId() == null) {
                    throw new PlanningService.InvalidRequestException("songId is required for songs");
                }
                yield planning.addSong(id, request.songId(), request.recordingId(), request.position());
            }
            case SCENE -> {
                if (request.sceneTitle() == null || request.sceneTitle().isBlank()) {
                    throw new PlanningService.InvalidRequestException("sceneTitle is required for scenes");
                }
                yield planning.addScene(id, request.sceneTitle(), request.sceneStarts(), request.sceneEnds(),
                        request.position());
            }
            case CLOCK -> planning.addClock(id, request.label(), request.position());
            case SLOT -> throw new PlanningService.InvalidRequestException(
                    "variable slots come from liturgy templates");
            case NARRATION -> throw new PlanningService.InvalidRequestException(
                    "narrations come from the event's script");
            case TIMER -> {
                if (request.timer() == null) {
                    throw new PlanningService.InvalidRequestException("timer settings are required for timers");
                }
                yield planning.addTimer(id, request.label(), request.timer(), request.position());
            }
        });
    }

    /** Fills a variable slot with the item chosen for this event (a song, media or slide, as the slot expects). */
    @PutMapping("/{id}/items/{itemId}/fill")
    @PreAuthorize(CAN_EDIT)
    EventDetail fillSlot(@PathVariable UUID id, @PathVariable UUID itemId, @RequestBody ItemSpec spec) {
        return detail(planning.fillSlot(id, itemId, spec));
    }

    /** Label of a clock or timer and, for timers, their settings. */
    @PutMapping("/{id}/items/{itemId}/clock")
    @PreAuthorize(CAN_EDIT)
    EventDetail editClockOrTimer(@PathVariable UUID id, @PathVariable UUID itemId, @Valid @RequestBody ClockRequest request) {
        return detail(planning.editClockOrTimer(id, itemId, request.label(), request.timer()));
    }

    @PutMapping("/{id}/items/{itemId}/scene")
    @PreAuthorize(CAN_EDIT)
    EventDetail editScene(@PathVariable UUID id, @PathVariable UUID itemId, @Valid @RequestBody SceneRequest request) {
        return detail(planning.editScene(id, itemId, request.title(), request.starts(), request.ends()));
    }

    /** Background music of an item or a scene ({@code source} null: inherit). */
    @PutMapping("/{id}/items/{itemId}/background")
    @PreAuthorize(CAN_EDIT)
    EventDetail setItemBackground(@PathVariable UUID id, @PathVariable UUID itemId, @RequestBody BackgroundRequest request) {
        return detail(planning.setItemBackground(id, itemId, request.source()));
    }

    /** Slide appearance of the event: background image, text colour and size (null fields: the songs' own). */
    @PutMapping("/{id}/style")
    @PreAuthorize(CAN_EDIT)
    EventDetail setEventStyle(@PathVariable UUID id, @RequestBody webpresenter.server.songs.SlideStyle style) {
        return detail(planning.setEventStyle(id, style));
    }

    /** Slide appearance of an item (null fields inherit the event's, then the song's). */
    @PutMapping("/{id}/items/{itemId}/style")
    @PreAuthorize(CAN_EDIT)
    EventDetail setItemStyle(@PathVariable UUID id, @PathVariable UUID itemId,
            @RequestBody webpresenter.server.songs.SlideStyle style) {
        return detail(planning.setItemStyle(id, itemId, style));
    }

    /** Background music of the event ({@code source} null: the platform's). */
    @PutMapping("/{id}/background")
    @PreAuthorize(CAN_EDIT)
    EventDetail setEventBackground(@PathVariable UUID id, @RequestBody BackgroundRequest request) {
        return detail(planning.setEventBackground(id, request.source()));
    }

    /** Chooses which recording of the song plays (null: lyrics only). */
    @PutMapping("/{id}/items/{itemId}/recording")
    @PreAuthorize(CAN_EDIT)
    EventDetail chooseRecording(@PathVariable UUID id, @PathVariable UUID itemId, @RequestBody RecordingChoice choice) {
        return detail(planning.chooseRecording(id, itemId, choice.recordingId()));
    }

    @PutMapping("/{id}/items/{itemId}")
    @PreAuthorize(CAN_EDIT)
    EventDetail editSlide(@PathVariable UUID id, @PathVariable UUID itemId, @Valid @RequestBody SlideRequest request) {
        return detail(planning.editSlide(id, itemId, request.slideTitle(), request.slideBody()));
    }

    @DeleteMapping("/{id}/items/{itemId}")
    @PreAuthorize(CAN_EDIT)
    EventDetail removeItem(@PathVariable UUID id, @PathVariable UUID itemId) {
        return detail(planning.removeItem(id, itemId));
    }

    @PutMapping("/{id}/items/order")
    @PreAuthorize(CAN_EDIT)
    EventDetail reorder(@PathVariable UUID id, @Valid @RequestBody OrderRequest request) {
        return detail(planning.reorder(id, request.itemIds()));
    }

    /** Makes this the current event: players download all its media (again, for failed items). */
    @PostMapping("/{id}/current")
    @PreAuthorize(CAN_EDIT)
    EventDetail makeCurrent(@PathVariable UUID id) {
        return detail(planning.makeCurrent(id));
    }

    @DeleteMapping("/current")
    @PreAuthorize(CAN_EDIT)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void clearCurrent() {
        planning.clearCurrent();
    }

    private EventDetail detail(PlannedEvent event) {
        List<ItemView> items = event.items().stream().map(i -> switch (i.type()) {
            case MEDIA -> {
                MediaView media = catalog.find(i.mediaId())
                        .map(m -> new MediaView(m.id(), m.title(), m.kind(), m.durationMs()))
                        .orElse(new MediaView(i.mediaId(), "(mídia removida)", null, null));
                yield new ItemView(i.id(), i.type(), media.title(), media, null, null, null, background(i.background()), null, null);
            }
            case SLIDE -> new ItemView(i.id(), i.type(), i.slideTitle(), null, new SlideView(i.slideTitle(), i.slideBody()),
                    null, null, background(i.background()), null, null);
            case SCENE -> new ItemView(i.id(), i.type(), i.sceneTitle(), null, null, null,
                    new SceneView(i.sceneTitle(), i.sceneStarts(), i.sceneEnds()), background(i.background()), null, null);
            case CLOCK -> new ItemView(i.id(), i.type(), i.label() == null ? "Relógio" : i.label(), null, null, null, null,
                    background(i.background()), i.label(), null);
            case SLOT -> new ItemView(i.id(), i.type(), i.label(), null, null, null, null, background(i.background()),
                    i.label(), null, i.slotKind());
            case NARRATION -> new ItemView(i.id(), i.type(), i.label(), null, null, null, null,
                    background(i.background()), null, null);
            case TIMER -> new ItemView(i.id(), i.type(), i.label() == null ? "Cronômetro" : i.label(), null, null, null,
                    null, background(i.background()), i.label(), new TimerView(i.timerMode(), i.timerTime(),
                            i.timerDurationSeconds(), planning.signals(i.timerSignals()).stream()
                                    .map(sig -> new SignalView(sig.beforeEndSeconds(), sig.soundMediaId(),
                                            catalog.find(sig.soundMediaId()).map(m -> m.title()).orElse("(som removido)")))
                                    .toList()));
            case SONG -> {
                SongView song = songs.find(i.songId()).map(plan -> {
                    var recording = i.recordingId() == null ? null : plan.recording(i.recordingId()).orElse(null);
                    Long duration = recording == null ? null : catalog.find(recording.mediaId()).map(m -> m.durationMs()).orElse(null);
                    return new SongView(plan.id(), plan.title(), plan.slides().size(),
                            recording == null ? null : recording.id(), recording == null ? null : recording.kind().name(),
                            recording != null && recording.cueStartMs().stream().anyMatch(java.util.Objects::nonNull),
                            duration, plan.recordings().stream()
                                    .map(r -> new RecordingOption(r.id(), r.kind().name(),
                                            r.cueStartMs().stream().anyMatch(java.util.Objects::nonNull)))
                                    .toList());
                }).orElse(new SongView(i.songId(), "(música removida)", 0, null, null, false, null, List.of()));
                yield new ItemView(i.id(), i.type(), song.title(), null, null, song, null, background(i.background()), null, null);
            }
        }).map(view -> event.items().stream().filter(i -> i.id().equals(view.id())).findFirst()
                .map(i -> view.with(styleView(planning.style(i.slideStyle())), i.fromScript())).orElse(view)).toList();
        return new EventDetail(event.id(), event.title(), event.startsAt(), event.current(), items,
                event.createdBy(), event.updatedAt(), background(event.background()), event.templateId(),
                event.templateDate(), event.pendingSlots(), styleView(planning.style(event.slideStyle())),
                scripts.existsById(event.id()));
    }

    private StyleView styleView(webpresenter.server.songs.SlideStyle style) {
        if (style == null || style.isEmpty()) {
            return null;
        }
        var image = style.backgroundMediaId() == null ? null : catalog.find(style.backgroundMediaId()).orElse(null);
        return new StyleView(style.backgroundMediaId(), image == null ? null : image.title(),
                image == null ? null : catalog.downloadUrl(image.id()).url().toString(), style.textColor(), style.textScale());
    }

    private BackgroundView background(webpresenter.server.playlists.BackgroundSource source) {
        return source == null ? null : new BackgroundView(source, playlists.describe(source));
    }

    // ------------------------------------------------------------------ requests and views

    record EventRequest(@NotBlank @Size(max = 200) String title, Instant startsAt) {}

    record NewItemRequest(@NotNull ItemType type, UUID mediaId, @Size(max = 200) String slideTitle,
            @Size(max = 4000) String slideBody, UUID songId, UUID recordingId, @Size(max = 200) String sceneTitle,
            java.time.LocalTime sceneStarts, java.time.LocalTime sceneEnds, @Size(max = 200) String label,
            TimerSettings timer, Integer position) {}

    record ClockRequest(@Size(max = 200) String label, TimerSettings timer) {}

    record TimerView(TimerSettings.Mode mode, java.time.LocalTime time, Integer durationSeconds, List<SignalView> signals) {}

    /** @param sound title of the sound */
    record SignalView(int beforeEndSeconds, UUID soundMediaId, String sound) {}

    record SceneRequest(@NotBlank @Size(max = 200) String title, java.time.LocalTime starts, java.time.LocalTime ends) {}

    record BackgroundRequest(webpresenter.server.playlists.BackgroundSource source) {}

    /** @param name display name ("Playlist Recepção", a track title, "Silêncio") */
    record BackgroundView(webpresenter.server.playlists.BackgroundSource source, String name) {}

    record SceneView(String title, java.time.LocalTime starts, java.time.LocalTime ends) {}

    record RecordingChoice(UUID recordingId) {}

    record SlideRequest(@NotBlank @Size(max = 200) String slideTitle, @Size(max = 4000) String slideBody) {}

    record OrderRequest(@NotEmpty List<UUID> itemIds) {}

    /**
     * @param templateId the liturgy template it was made from, with {@code templateDate}
     * @param pendingSlots variable slots still to be filled
     */
    record EventSummary(UUID id, String title, Instant startsAt, boolean current, int itemCount, Instant updatedAt,
            UUID templateId, java.time.LocalDate templateDate, long pendingSlots, boolean hasScript) {
        static EventSummary of(PlannedEvent e, boolean hasScript) {
            return new EventSummary(e.id(), e.title(), e.startsAt(), e.current(), e.items().size(), e.updatedAt(),
                    e.templateId(), e.templateDate(), e.pendingSlots(), hasScript);
        }
    }

    /** @param background the event's own background music, or null (platform default) */
    record EventDetail(UUID id, String title, Instant startsAt, boolean current, List<ItemView> items,
            String createdBy, Instant updatedAt, BackgroundView background, UUID templateId,
            java.time.LocalDate templateDate, long pendingSlots, StyleView style, boolean hasScript) {}

    /** @param background the item's (or scene's) own background music, or null (inherited) */
    /**
     * @param slotKind for a variable slot not filled yet: what it expects
     * @param style the item's own slide appearance (null fields inherit)
     * @param fromScript content and order are edited in the event's script
     */
    record ItemView(UUID id, ItemType type, String title, MediaView media, SlideView slide, SongView song,
            SceneView scene, BackgroundView background, String label, TimerView timer, ItemSpec.SlotKind slotKind,
            StyleView style, boolean fromScript) {

        ItemView(UUID id, ItemType type, String title, MediaView media, SlideView slide, SongView song,
                SceneView scene, BackgroundView background, String label, TimerView timer) {
            this(id, type, title, media, slide, song, scene, background, label, timer, null, null, false);
        }

        ItemView(UUID id, ItemType type, String title, MediaView media, SlideView slide, SongView song,
                SceneView scene, BackgroundView background, String label, TimerView timer, ItemSpec.SlotKind slotKind) {
            this(id, type, title, media, slide, song, scene, background, label, timer, slotKind, null, false);
        }

        ItemView with(StyleView style, boolean fromScript) {
            return new ItemView(id, type, title, media, slide, song, scene, background, label, timer, slotKind, style,
                    fromScript);
        }
    }

    /** @param backgroundTitle and {@code backgroundUrl}: the background image, for display */
    record StyleView(UUID backgroundMediaId, String backgroundTitle, String backgroundUrl, String textColor, Integer textScale) {}

    /** A song item: chosen recording (null: lyrics only) and the recordings available. */
    record SongView(UUID id, String title, int slideCount, UUID recordingId, String recordingKind, boolean timed,
            Long durationMs, List<RecordingOption> recordings) {}

    record RecordingOption(UUID id, String kind, boolean timed) {}

    record MediaView(UUID id, String title, MediaKind kind, Long durationMs) {}

    record SlideView(String title, String body) {}

    // ------------------------------------------------------------------ errors

    @ExceptionHandler(PlanningService.NotFoundException.class)
    ProblemDetail notFound(RuntimeException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(org.springframework.orm.ObjectOptimisticLockingFailureException.class)
    ProblemDetail concurrentEdit(RuntimeException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "the event was changed by someone else at the same time; reload it and try again");
    }

    @ExceptionHandler(PlanningService.InvalidRequestException.class)
    ProblemDetail invalid(RuntimeException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
    }
}
