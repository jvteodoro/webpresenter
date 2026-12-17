package webpresenter.server.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;

@WebMvcTest(TeamController.class)
@Import({SecurityConfig.class, CorsConfig.class, TeamControllerTests.Fake.class})
class TeamControllerTests {

    static final String ADMIN_ID = "a0000000-0000-4000-8000-000000000001";

    @Autowired
    MockMvc mvc;

    @Autowired
    InMemoryTeam team;

    @MockitoBean
    JwtDecoder jwtDecoder;

    @BeforeEach
    void reset() {
        team.people.clear();
        team.people.put(ADMIN_ID, new TeamDirectory.Member(ADMIN_ID, "admin", "Admin", "Sistema", null, true,
                Role.ADMIN, Instant.EPOCH));
    }

    @Test
    void onlyAdministratorsSeeTheTeam() throws Exception {
        mvc.perform(get("/api/team/members").with(as("tecnico", "x", Role.AV_TECHNICIAN))).andExpect(status().isForbidden());
        mvc.perform(get("/api/team/members").with(as("musico", "y", Role.MUSICIAN))).andExpect(status().isForbidden());
        mvc.perform(get("/api/team/members").with(admin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].username").value("admin"))
                .andExpect(jsonPath("$[0].role").value("ADMIN"));
    }

    @Test
    void createsAPersonWithARoleAndATemporaryPassword() throws Exception {
        send(post("/api/team/members"), """
                {"username":"Maria.Silva","firstName":"Maria","lastName":"Silva","email":"","role":"MUSICIAN","password":"primeiro-acesso"}""")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("maria.silva"))
                .andExpect(jsonPath("$.role").value("MUSICIAN"));
        assertThat(team.passwords).containsValue("primeiro-acesso (temporária)");
    }

    @Test
    void rejectsAShortPasswordOrABadUsername() throws Exception {
        send(post("/api/team/members"), """
                {"username":"ma","firstName":"Maria","lastName":"Silva","role":"MUSICIAN","password":"curta"}""")
                .andExpect(status().isBadRequest());
    }

    @Test
    void changesTheRoleAndSignInOfSomeoneElse() throws Exception {
        String id = team.create(new TeamDirectory.NewMember("joao", "João", "Souza", null, Role.MUSICIAN, "12345678")).id();
        send(put("/api/team/members/" + id), """
                {"firstName":"João","lastName":"Souza","role":"WORSHIP_LEADER","enabled":false}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("WORSHIP_LEADER"))
                .andExpect(jsonPath("$.enabled").value(false));
    }

    @Test
    void anAdministratorCannotTakeAwayTheirOwnAccess() throws Exception {
        send(put("/api/team/members/" + ADMIN_ID), """
                {"firstName":"Admin","lastName":"Sistema","role":"MUSICIAN","enabled":true}""")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Você não pode tirar o seu próprio acesso de administrador."));
        send(put("/api/team/members/" + ADMIN_ID), """
                {"firstName":"Admin","lastName":"Sistema","role":"ADMIN","enabled":false}""")
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/team/members/" + ADMIN_ID).with(admin())).andExpect(status().isConflict());
        assertThat(team.people.get(ADMIN_ID).role()).isEqualTo(Role.ADMIN);
        // Renaming oneself is fine.
        send(put("/api/team/members/" + ADMIN_ID), """
                {"firstName":"Ana","lastName":"Admin","role":"ADMIN","enabled":true}""")
                .andExpect(status().isOk());
    }

    @Test
    void setsAPasswordAndDeletesSomeoneElse() throws Exception {
        String id = team.create(new TeamDirectory.NewMember("joao", "João", "Souza", null, Role.MUSICIAN, "12345678")).id();
        send(put("/api/team/members/" + id + "/password"), """
                {"password":"nova-senha-1","temporary":true}""").andExpect(status().isNoContent());
        assertThat(team.passwords.get(id)).isEqualTo("nova-senha-1 (temporária)");
        mvc.perform(delete("/api/team/members/" + id).with(admin())).andExpect(status().isNoContent());
        assertThat(team.people).doesNotContainKey(id);
    }

    @Test
    void keycloaksRefusalsReachThePerson() throws Exception {
        team.create(new TeamDirectory.NewMember("joao", "João", "Souza", null, Role.MUSICIAN, "12345678"));
        send(post("/api/team/members"), """
                {"username":"joao","firstName":"João","lastName":"Outro","role":"MUSICIAN","password":"12345678"}""")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Já existe uma pessoa com esse usuário."));
    }

    private org.springframework.test.web.servlet.ResultActions send(MockHttpServletRequestBuilder request, String json)
            throws Exception {
        return mvc.perform(request.with(admin()).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private static JwtRequestPostProcessor admin() {
        return as("admin", ADMIN_ID, Role.ADMIN);
    }

    private static JwtRequestPostProcessor as(String username, String subject, Role role) {
        return jwt().jwt(j -> j.subject(subject).claim("preferred_username", username))
                .authorities(new SimpleGrantedAuthority(role.authority()));
    }

    @TestConfiguration
    static class Fake {
        @Bean
        InMemoryTeam teamDirectory() {
            return new InMemoryTeam();
        }
    }

    /** The team as Keycloak would keep it, with its "already exists" refusal. */
    static class InMemoryTeam implements TeamDirectory {
        final Map<String, Member> people = new LinkedHashMap<>();
        final Map<String, String> passwords = new LinkedHashMap<>();

        @Override
        public List<Member> members() {
            return new ArrayList<>(people.values());
        }

        @Override
        public Member create(NewMember m) {
            if (people.values().stream().anyMatch(p -> p.username().equals(m.username()))) {
                throw new TeamException(409, "Já existe uma pessoa com esse usuário.");
            }
            String id = UUID.randomUUID().toString();
            people.put(id, new Member(id, m.username(), m.firstName(), m.lastName(), m.email(), true, m.role(),
                    Instant.now()));
            passwords.put(id, m.temporaryPassword() + " (temporária)");
            return people.get(id);
        }

        @Override
        public Member update(String id, MemberChange c) {
            Member p = people.get(id);
            people.put(id, new Member(id, p.username(), c.firstName(), c.lastName(), c.email(), c.enabled(), c.role(),
                    p.createdAt()));
            return people.get(id);
        }

        @Override
        public void setPassword(String id, String password, boolean temporary) {
            passwords.put(id, password + (temporary ? " (temporária)" : ""));
        }

        @Override
        public void delete(String id) {
            people.remove(id);
        }
    }
}
