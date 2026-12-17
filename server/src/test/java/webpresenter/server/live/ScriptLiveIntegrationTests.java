package webpresenter.server.live;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import webpresenter.protocol.Message;
import webpresenter.server.TestInfrastructure;
import webpresenter.server.TestMedia;
import webpresenter.server.devices.TestPlayers;

/** The script of an event: it makes the event's items, and the live presentation follows it. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@Import(TestInfrastructure.class)
class ScriptLiveIntegrationTests {

    @LocalServerPort
    int port;

    @Autowired
    MockMvc mvc;

    @Autowired
    JsonMapper json;

    @TempDir
    Path dir;

    String event;
    String audio;

    @BeforeEach
    void createEvent() throws Exception {
        audio = body(mvc.perform(multipart("/api/media")
                .file(new MockMultipartFile("file", "sino.m4a", "audio/mp4", Files.readAllBytes(TestMedia.audio(dir))))
                .with(user("AV_TECHNICIAN")))).get("id").asString();
        event = body(send(post("/api/events"), "{\"title\":\"Cantata\"}")).get("id").asString();
    }

    @AfterEach
    void clearCurrentEvent() throws Exception {
        mvc.perform(delete("/api/events/current").with(user("ADMIN")));
    }

    @Test
    void savingTheScriptMakesTheEventsItemsAndKeepsTheirIds() throws Exception {
        JsonNode first = body(save(null, scene("c1", "Anúncio"), p("Era uma vez"), media("m1", audio), p("E então"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.segments.length()").value(4)));
        JsonNode items = body(mvc.perform(get("/api/events/" + event).with(user("MUSICIAN"))
                ).andExpect(jsonPath("$.hasScript").value(true))
                .andExpect(jsonPath("$.items[*].type").value(org.hamcrest.Matchers.contains("SCENE", "NARRATION", "MEDIA", "NARRATION")))
                .andExpect(jsonPath("$.items[1].title").value("Era uma vez"))).get("items");

        // What was added by hand stays where it is; script items are edited in the script only.
        JsonNode withClock = body(send(post("/api/events/" + event + "/items"), "{\"type\":\"CLOCK\",\"label\":\"Intervalo\",\"position\":3}"));
        String clock = withClock.at("/items/3/id").asString();
        mvc.perform(delete("/api/events/" + event + "/items/" + items.at("/2/id").asString()).with(user("WORSHIP_LEADER")))
                .andExpect(status().isBadRequest());

        save(first.get("version").asLong(), p("Capa"), scene("c1", "Nazaré"), p("Era uma vez em Nazaré"), media("m1", audio),
                p("E então"), media("m2", audio)).andExpect(status().isOk());
        JsonNode after = body(mvc.perform(get("/api/events/" + event).with(user("MUSICIAN")))).get("items");
        assertThat(after.findValuesAsString("type")).containsExactly("SCENE", "NARRATION", "MEDIA", "CLOCK", "NARRATION", "MEDIA");
        assertThat(after.at("/0/title").asString()).isEqualTo("Nazaré");
        assertThat(after.at("/1/id").asString()).isEqualTo(items.at("/1/id").asString());
        assertThat(after.at("/2/id").asString()).isEqualTo(items.at("/2/id").asString());
        assertThat(after.at("/3/id").asString()).isEqualTo(clock);

        // Saving from an old version is refused; musicians only read.
        save(first.get("version").asLong(), p("x")).andExpect(status().isConflict());
        mvc.perform(put("/api/events/" + event + "/script").with(user("MUSICIAN"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"content\":{\"type\":\"doc\"}}")).andExpect(status().isForbidden());
    }

    @Test
    void aCueWhoseFileIsGoneDoesNotLoseTheText() throws Exception {
        save(null, p("Boa noite"), media("m1", "00000000-0000-0000-0000-00000000dead"), p("Até logo"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.segments[1].itemId").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.segments[2].itemId").isNotEmpty())
                .andExpect(jsonPath("$.content.content.length()").value(3));
    }

    @Test
    void aScriptStartedFromAnEventTakesItsItems() throws Exception {
        String item = body(send(post("/api/events/" + event + "/items"), "{\"type\":\"MEDIA\",\"mediaId\":\"" + audio + "\"}"))
                .at("/items/0/id").asString();
        save(null, p("Abertura"), media(item, audio)).andExpect(status().isOk());
        mvc.perform(get("/api/events/" + event).with(user("MUSICIAN")))
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[1].id").value(item))
                .andExpect(jsonPath("$.items[1].fromScript").value(true));
    }

    @Test
    void aNarrationInASceneShowsTheScenesTitle() throws Exception {
        save(null, scene("c1", "Parte 2 — A Viagem"), p("Em cumprimento à promessa")).andExpect(status().isOk());
        send(post("/api/events/" + event + "/current"), "{}").andExpect(status().isOk());
        try (var player = TestPlayers.approved(port, mvc)) {
            var narration = player.expect(Message.Prepare.class).items().getFirst();
            assertThat(narration.type()).isEqualTo(Message.ItemType.SLIDE);
            assertThat(narration.slide().title()).isEqualTo("Parte 2 — A Viagem");
            assertThat(narration.slide().body()).isEmpty();
        }
    }

    @Test
    void theNarrationAfterAMediaStartsWhenItEnds() throws Exception {
        JsonNode script = body(save(null, p("Boa noite"), media("m1", audio), p("E então"), media("m2", audio)));
        String media = script.at("/segments/1/itemId").asString();
        String narration = script.at("/segments/2/itemId").asString();
        send(post("/api/events/" + event + "/current"), "{}").andExpect(status().isOk());
        try (var player = TestPlayers.approved(port, mvc)) {
            Message.Prepare prepare = player.expect(Message.Prepare.class);
            // Players know a narration as a slide without text.
            assertThat(prepare.items().getFirst().type()).isEqualTo(Message.ItemType.SLIDE);
            assertThat(prepare.items().getFirst().slide().title()).isEmpty();

            command("PLAY", media);
            assertThat(player.expect(Message.Play.class).itemId()).isEqualTo(media);
            player.send(new Message.PlaybackState(media, Message.PlaybackStatus.ENDED, 2000, 2000, null));
            assertThat(player.expect(Message.Play.class).itemId()).isEqualTo(narration);
            await().untilAsserted(() -> mvc.perform(get("/api/live").with(user("MUSICIAN")))
                    .andExpect(jsonPath("$.status").value("SHOWING"))
                    .andExpect(jsonPath("$.currentIndex").value(2))
                    .andExpect(jsonPath("$.items[2].type").value("NARRATION")));
            // "Next" pressed for the end of the media does not skip the narration; later it moves on.
            command("NEXT", null).andExpect(jsonPath("$.currentIndex").value(2));
            Thread.sleep(1600);
            command("NEXT", null).andExpect(jsonPath("$.currentIndex").value(3));
        }
    }

    // ------------------------------------------------------------------ helpers

    private ResultActions save(Long version, String... blocks) throws Exception {
        return send(put("/api/events/" + event + "/script"), "{\"version\":" + version
                + ",\"content\":{\"type\":\"doc\",\"content\":[" + String.join(",", blocks) + "]}}");
    }

    private ResultActions command(String action, String itemId) throws Exception {
        return send(post("/api/live/commands"), "{\"action\":\"" + action + "\""
                + (itemId == null ? "" : ",\"itemId\":\"" + itemId + "\"") + "}");
    }

    private ResultActions send(MockHttpServletRequestBuilder request, String body) throws Exception {
        return mvc.perform(request.with(user("WORSHIP_LEADER")).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }

    private static String p(String text) {
        return "{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"" + text + "\"}]}";
    }

    private static String scene(String id, String title) {
        return "{\"type\":\"cue\",\"attrs\":{\"id\":\"" + id + "\",\"kind\":\"SCENE\",\"title\":\"" + title + "\"}}";
    }

    private static String media(String id, String media) {
        return "{\"type\":\"cue\",\"attrs\":{\"id\":\"" + id + "\",\"kind\":\"MEDIA\",\"title\":\"Sino\",\"mediaId\":\"" + media + "\"}}";
    }

    private static RequestPostProcessor user(String role) {
        return jwt().jwt(j -> j.subject(role).claim("preferred_username", role.toLowerCase()))
                .authorities(new SimpleGrantedAuthority("ROLE_" + role));
    }
}
