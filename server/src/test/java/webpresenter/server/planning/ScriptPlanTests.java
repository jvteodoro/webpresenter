package webpresenter.server.planning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalTime;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import webpresenter.server.playlists.BackgroundSource;

/** What a script document presents. */
class ScriptPlanTests {

    private static final UUID MEDIA = UUID.fromString("00000000-0000-0000-0000-000000000001");

    @Test
    void textBetweenCuesIsNarrationExceptCoverHeadingsAndNotes() {
        var plan = parse(p("Elenco: Maria, José"), cue("c1", "SCENE", "\"title\":\"Anúncio\",\"starts\":\"19:00\",\"ends\":\"19:20\""),
                "{\"type\":\"heading\",\"content\":[" + text("Nazaré") + "]}",
                p("Era uma vez"), "{\"type\":\"note\",\"content\":[" + p("Apagar as luzes") + "]}", p("uma jovem."),
                cue("s1", "SONG", "\"title\":\"Noite Feliz\",\"songId\":\"" + MEDIA + "\""),
                "{\"type\":\"paragraph\"}",
                cue("m1", "MEDIA", "\"title\":\"Estrela\",\"mediaId\":\"" + MEDIA + "\""), p("Fim."));
        assertThat(plan.entries()).extracting(ScriptPlan.Entry::key).containsExactly("c1", "c1:n", "s1", "m1", "m1:n");
        assertThat(plan.entries()).extracting(ScriptPlan.Entry::title)
                .containsExactly("Anúncio", "Era uma vez uma jovem.", "Noite Feliz", "Estrela", "Fim.");
        assertThat(plan.entries().getFirst().ends()).isEqualTo(LocalTime.of(19, 20));
    }

    @Test
    void withoutScenesTheFirstTextIsNarration() {
        assertThat(parse(p("Boa noite")).entries()).singleElement()
                .satisfies(e -> assertThat(e.key()).isEqualTo("start:n"));
    }

    @Test
    void backgroundMusicLastsUntilAnotherOrTheNextScene() {
        String music = "\"title\":\"Piano\",\"background\":{\"kind\":\"MEDIA\",\"ref\":\"" + MEDIA + "\"}";
        var plan = parse(cue("c1", "SCENE", "\"title\":\"Um\""), p("a"), cue("b1", "BACKGROUND", music), p("b"),
                cue("e1", "EFFECT", "\"mediaId\":\"" + MEDIA + "\""), p("c"),
                cue("b2", "BACKGROUND", "\"title\":\"Silêncio\",\"background\":{\"kind\":\"SILENCE\"}"),
                cue("c2", "SCENE", "\"title\":\"Dois\""), p("d"));
        var piano = BackgroundSource.media(MEDIA);
        assertThat(plan.entries()).extracting(ScriptPlan.Entry::key)
                .containsExactly("c1", "c1:n", "b1:n", "e1", "e1:n", "b2:n", "c2", "c2:n");
        assertThat(plan.entries()).extracting(ScriptPlan.Entry::background)
                .containsExactly(null, null, piano, piano, piano, BackgroundSource.silence(), null, null);
        // Music without text after it still has its moment.
        assertThat(plan.entries().get(5).title()).isEqualTo("Fundo musical: Silêncio");
    }

    @Test
    void refusesWhatIsNotAScript() {
        assertThatThrownBy(() -> ScriptPlan.parse(json("{\"type\":\"paragraph\"}")))
                .isInstanceOf(PlanningService.InvalidRequestException.class);
        assertThatThrownBy(() -> parse(cue("x", "FOGUETE", "\"title\":\"?\"")))
                .isInstanceOf(PlanningService.InvalidRequestException.class);
    }

    private static ScriptPlan parse(String... blocks) {
        return ScriptPlan.parse(json("{\"type\":\"doc\",\"content\":[" + String.join(",", blocks) + "]}"));
    }

    private static tools.jackson.databind.JsonNode json(String text) {
        return JsonMapper.builder().build().readTree(text);
    }

    private static String text(String value) {
        return "{\"type\":\"text\",\"text\":\"" + value + "\"}";
    }

    private static String p(String value) {
        return "{\"type\":\"paragraph\",\"content\":[" + text(value) + "]}";
    }

    private static String cue(String id, String kind, String attrs) {
        return "{\"type\":\"cue\",\"attrs\":{\"id\":\"" + id + "\",\"kind\":\"" + kind + "\"," + attrs + "}}";
    }
}
