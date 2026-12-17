package webpresenter.server.planning;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Scripts of events. Saving a script makes the event follow it: every cue and narration of the
 * document is an item, in the document's order. Items added by hand in the event (a countdown
 * before the start, for example) are kept after the script item they follow.
 */
@Service
class ScriptService {

    private static final Logger log = LoggerFactory.getLogger(ScriptService.class);
    /** Characters of JSON; documents may embed small pictures. */
    static final int MAX_CONTENT = 10_000_000;

    private final EventScriptRepository scripts;
    private final PlanningService planning;
    private final JsonMapper json;
    private final Clock clock = Clock.systemUTC();

    ScriptService(EventScriptRepository scripts, PlanningService planning, JsonMapper json) {
        this.scripts = scripts;
        this.planning = planning;
        this.json = json;
    }

    /**
     * @param content null when the event has no script yet (then {@code version} is null too)
     * @param segments what the document presents, in order
     */
    record Script(PlannedEvent event, JsonNode content, Long version, Instant updatedAt, String updatedBy,
            List<Segment> segments) {}

    /**
     * @param key see {@link ScriptPlan.Entry#key()}
     * @param itemId the event's item, or null when it could not be made (its song or media is gone)
     */
    record Segment(String key, ItemType type, String title, UUID itemId) {}

    @Transactional(readOnly = true)
    Script get(UUID eventId) {
        PlannedEvent event = planning.get(eventId);
        return scripts.findById(eventId).map(s -> view(event, s))
                .orElseGet(() -> new Script(event, null, null, null, null, List.of()));
    }

    /**
     * Stores the script and updates the event's items.
     *
     * @param version the version the change was made from (null: the event had no script)
     */
    @Transactional
    Script save(UUID eventId, JsonNode content, Long version, String user) {
        PlannedEvent event = planning.get(eventId);
        ScriptPlan plan = ScriptPlan.parse(content);
        String stored = json.writeValueAsString(content);
        if (stored.length() > MAX_CONTENT) {
            throw new PlanningService.InvalidRequestException("the script is too large; use fewer or smaller pictures");
        }
        EventScript script = scripts.findById(eventId).orElse(null);
        if (!Objects.equals(version, script == null ? null : script.version())) {
            throw new ScriptConflictException();
        }
        ScriptPlan previous = script == null ? ScriptPlan.EMPTY : ScriptPlan.parse(json.readTree(script.content()));
        if (script == null) {
            script = new EventScript(eventId);
        }
        Instant now = clock.instant();
        script.write(stored, user, now);
        script = scripts.saveAndFlush(script);
        follow(event, previous, plan, now);
        return view(event, script);
    }

    /** Makes the event's items those of the plan. */
    private void follow(PlannedEvent event, ScriptPlan previous, ScriptPlan plan, Instant now) {
        Map<UUID, EventItem> current = new LinkedHashMap<>();
        event.items().forEach(i -> current.put(i.id(), i));
        List<String> before = signature(event.items());
        Map<String, ScriptPlan.Entry> was = new HashMap<>();
        previous.entries().forEach(e -> was.put(e.key(), e));

        Map<UUID, EventItem> wanted = new LinkedHashMap<>();
        for (ScriptPlan.Entry entry : plan.entries()) {
            UUID id = itemId(event, entry.key());
            EventItem existing = current.get(id);
            if (wanted.containsKey(id) || (existing != null && existing.type() != entry.type())) {
                continue; // a repeated cue id: the first one counts
            }
            try {
                EventItem item = planning.scriptItem(event, id, entry);
                if (existing != null) {
                    existing.takeContent(item);
                    item = existing;
                }
                item.markFromScript();
                // The script only touches the background music it sets (or stopped setting); one chosen
                // in the event for this item stays.
                var old = was.get(entry.key());
                if (entry.background() != null) {
                    item.setBackground(entry.background());
                } else if (old != null && old.background() != null && old.background().equals(item.background())) {
                    item.setBackground(null);
                }
                wanted.put(id, item);
            } catch (PlanningService.InvalidRequestException e) {
                // The text must never be lost because a song or file left the library: the cue is
                // reported to the writer (a segment without item) and the rest is kept.
                log.info("script of event {}: cue {} skipped: {}", event.id(), entry.key(), e.getMessage());
            }
        }

        // Items added by hand stay after the script item they follow.
        Map<UUID, List<EventItem>> extras = new HashMap<>();
        UUID anchor = null;
        for (EventItem item : current.values()) {
            if (wanted.containsKey(item.id())) {
                anchor = item.id();
            } else if (!item.fromScript()) {
                extras.computeIfAbsent(anchor, k -> new ArrayList<>()).add(item);
            }
        }
        List<EventItem> result = new ArrayList<>(extras.getOrDefault(null, List.of()));
        wanted.forEach((id, item) -> {
            result.add(item);
            result.addAll(extras.getOrDefault(id, List.of()));
        });

        // Saving happens while typing: players and the live page only hear of real changes.
        if (!before.equals(signature(result))) {
            event.setItems(result, now);
            planning.changed(event);
        }
    }

    private Script view(PlannedEvent event, EventScript script) {
        JsonNode content = json.readTree(script.content());
        List<Segment> segments = ScriptPlan.parse(content).entries().stream().map(e -> {
            UUID id = itemId(event, e.key());
            boolean made = event.items().stream().anyMatch(i -> i.id().equals(id));
            return new Segment(e.key(), e.type(), e.title(), made ? id : null);
        }).toList();
        return new Script(event, content, script.version(), script.updatedAt(), script.updatedBy(), segments);
    }

    /**
     * The item of an entry: the event's own item when the cue was made from it (a script started
     * from an existing event), else an id derived from the event and the cue, so that a cue pasted
     * from another event's script is a different item.
     */
    private static UUID itemId(PlannedEvent event, String key) {
        for (EventItem item : event.items()) {
            if (item.id().toString().equals(key)) {
                return item.id();
            }
        }
        return UUID.nameUUIDFromBytes((event.id() + "/" + key).getBytes(StandardCharsets.UTF_8));
    }

    private static List<String> signature(List<EventItem> items) {
        return items.stream().map(i -> String.join("\u0001", String.valueOf(i.id()), i.type().name(),
                String.valueOf(i.mediaId()), String.valueOf(i.songId()), String.valueOf(i.recordingId()),
                String.valueOf(i.slideTitle()), String.valueOf(i.slideBody()), String.valueOf(i.sceneTitle()),
                String.valueOf(i.sceneStarts()), String.valueOf(i.sceneEnds()), String.valueOf(i.label()),
                String.valueOf(i.background()), String.valueOf(i.fromScript()))).toList();
    }

    static class ScriptConflictException extends RuntimeException {
        ScriptConflictException() {
            super("the script was changed by someone else; reload it before saving");
        }
    }
}
