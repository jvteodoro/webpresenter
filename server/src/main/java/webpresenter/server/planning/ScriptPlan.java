package webpresenter.server.planning;

import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;
import webpresenter.server.playlists.BackgroundSource;

/**
 * What a script document says is presented, in order. The document is ProseMirror JSON whose top
 * level mixes text blocks and {@code cue} nodes:
 *
 * <ul>
 *   <li>a SCENE, SONG, MEDIA, EFFECT or SLIDE cue is an item;
 *   <li>the text between two cues is a narration (an item too), except headings and {@code note}
 *       blocks (directions for the team). In a document with scenes, the text before the first one is
 *       the cover (title, cast…), not a narration;
 *   <li>a BACKGROUND cue is the background music from there on, until another one or the next scene.
 *       It always starts a narration, so the music has a moment to play in.
 * </ul>
 */
record ScriptPlan(List<Entry> entries) {

    static final ScriptPlan EMPTY = new ScriptPlan(List.of());

    private static final int EXCERPT = 90;

    /**
     * @param key identifies the entry in the document: the cue's id, or the id of the cue before a
     *     narration followed by {@value #NARRATION_SUFFIX}. Stable while the text is edited.
     * @param title scene name, slide title or the first words of a narration
     * @param background background music in effect, or null to inherit
     */
    record Entry(String key, ItemType type, String title, String body, UUID mediaId, UUID songId, UUID recordingId,
            LocalTime starts, LocalTime ends, BackgroundSource background) {}

    static final String NARRATION_SUFFIX = ":n";
    private static final String START = "start";

    static ScriptPlan parse(JsonNode document) {
        if (document == null || !"doc".equals(document.path("type").asString(""))) {
            throw new PlanningService.InvalidRequestException("the script must be a document");
        }
        List<JsonNode> blocks = new ArrayList<>();
        document.path("content").forEach(blocks::add);
        boolean hasScenes = blocks.stream().anyMatch(b -> isCue(b) && "SCENE".equals(attr(b, "kind")));

        List<Entry> entries = new ArrayList<>();
        String segment = START;
        boolean cover = hasScenes;
        BackgroundSource background = null;
        String musicTitle = null; // a BACKGROUND cue opened this narration
        StringBuilder text = new StringBuilder();
        for (JsonNode block : blocks) {
            if (!isCue(block)) {
                narrated(block, text);
                continue;
            }
            narration(entries, segment, cover, text, musicTitle, background);
            musicTitle = null;
            text.setLength(0);
            segment = attr(block, "id");
            if (segment == null) {
                throw new PlanningService.InvalidRequestException("every cue needs an id");
            }
            String title = attr(block, "title");
            switch (String.valueOf(attr(block, "kind"))) {
                case "SCENE" -> {
                    cover = false;
                    background = null;
                    LocalTime starts = time(attr(block, "starts"));
                    LocalTime ends = time(attr(block, "ends"));
                    boolean valid = starts == null || ends == null || ends.isAfter(starts);
                    entries.add(new Entry(segment, ItemType.SCENE, cut(title == null ? "Cena" : title, 200), null, null,
                            null, null, valid ? starts : null, valid ? ends : null, null));
                }
                case "SONG" -> entries.add(new Entry(segment, ItemType.SONG, title, null, null,
                        uuid(attr(block, "songId")), uuid(attr(block, "recordingId")), null, null, background));
                case "MEDIA", "EFFECT" -> entries.add(new Entry(segment, ItemType.MEDIA, title, null,
                        uuid(attr(block, "mediaId")), null, null, null, null, background));
                case "SLIDE" -> entries.add(new Entry(segment, ItemType.SLIDE, cut(title == null ? "Slide" : title, 200),
                        cut(attr(block, "body"), 4000), null, null, null, null, null, background));
                case "BACKGROUND" -> {
                    background = source(block.path("attrs").path("background"));
                    musicTitle = title == null ? "Fundo musical" : "Fundo musical: " + title;
                }
                default -> throw new PlanningService.InvalidRequestException("unknown cue " + attr(block, "kind"));
            }
        }
        narration(entries, segment, cover, text, musicTitle, background);
        return new ScriptPlan(List.copyOf(entries));
    }

    private static void narration(List<Entry> entries, String segment, boolean cover, StringBuilder text,
            String musicTitle, BackgroundSource background) {
        String words = cover ? "" : text.toString().strip().replaceAll("\\s+", " ");
        if (!words.isEmpty() || musicTitle != null) {
            entries.add(new Entry(segment + NARRATION_SUFFIX, ItemType.NARRATION,
                    words.isEmpty() ? cut(musicTitle, 200) : excerpt(words), null, null, null, null, null, null, background));
        }
    }

    /** Appends the text read aloud in a block: everything but headings and notes. */
    private static void narrated(JsonNode node, StringBuilder out) {
        String type = node.path("type").asString("");
        if (type.equals("heading") || type.equals("note")) {
            return;
        }
        if (type.equals("text")) {
            out.append(node.path("text").asString(""));
        } else if (type.equals("hardBreak")) {
            out.append(' ');
        }
        node.path("content").forEach(child -> narrated(child, out));
        if (!type.equals("text")) {
            out.append(' ');
        }
    }

    private static String excerpt(String words) {
        if (words.length() <= EXCERPT) {
            return words;
        }
        int space = words.lastIndexOf(' ', EXCERPT);
        return words.substring(0, space > EXCERPT / 2 ? space : EXCERPT) + "…";
    }

    private static boolean isCue(JsonNode block) {
        return "cue".equals(block.path("type").asString(""));
    }

    private static String attr(JsonNode node, String name) {
        JsonNode value = node.path("attrs").path(name);
        if (value.isMissingNode() || value.isNull()) {
            return null;
        }
        String text = value.asString("").strip();
        return text.isEmpty() ? null : text;
    }

    /** A source as stored by the web app ({"kind", "ref"}); null or unreadable: inherits. */
    private static BackgroundSource source(JsonNode node) {
        String kind = node.path("kind").asString("");
        try {
            return kind.isEmpty() ? null
                    : new BackgroundSource(BackgroundSource.Kind.valueOf(kind), uuid(node.path("ref").asString(null)));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static UUID uuid(String value) {
        try {
            return value == null ? null : UUID.fromString(value);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static LocalTime time(String value) {
        try {
            return value == null ? null : LocalTime.parse(value);
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static String cut(String value, int max) {
        return value == null || value.length() <= max ? value : value.substring(0, max);
    }
}
