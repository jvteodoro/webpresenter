package webpresenter.server.identity;

import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

/**
 * Users of the realm through Keycloak's admin REST API, signed in as the confidential client
 * {@code webpresenter-team} (a service account allowed to view and manage users only).
 */
class KeycloakTeamDirectory implements TeamDirectory {

    private static final ParameterizedTypeReference<List<UserRep>> USERS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<RoleRep>> ROLES = new ParameterizedTypeReference<>() {};
    /** Higher first: a person with several roles is shown with the highest. */
    private static final List<Role> RANK = List.of(Role.ADMIN, Role.AV_TECHNICIAN, Role.WORSHIP_LEADER, Role.MUSICIAN);

    private final RestClient http;
    private final TeamConfig.KeycloakAdminProperties properties;
    private final Clock clock;
    private final Map<Role, RoleRep> roleReps = new ConcurrentHashMap<>();
    private String token;
    private Instant tokenExpires = Instant.EPOCH;

    KeycloakTeamDirectory(RestClient.Builder builder, TeamConfig.KeycloakAdminProperties properties, Clock clock) {
        this.http = builder.baseUrl(properties.url()).build();
        this.properties = properties;
        this.clock = clock;
    }

    @Override
    public List<Member> members() {
        // One call per role rather than per person.
        Map<String, Role> roles = new HashMap<>();
        for (Role role : RANK.reversed()) {
            for (UserRep u : call(() -> admin().get().uri("/roles/{name}/users?max=1000", role.keycloakName())
                    .retrieve().body(USERS))) {
                roles.put(u.id(), role); // higher roles last: they win
            }
        }
        List<UserRep> users = call(() -> admin().get().uri("/users?max=1000&briefRepresentation=false")
                .retrieve().body(USERS));
        return users.stream()
                .filter(u -> u.serviceAccountClientId() == null && !u.username().startsWith("service-account-"))
                .map(u -> member(u, roles.get(u.id())))
                .sorted(Comparator.comparing((Member m) -> displayName(m).toLowerCase()))
                .toList();
    }

    @Override
    public Member create(NewMember m) {
        var credential = new CredentialRep("password", m.temporaryPassword(), true);
        var rep = new NewUserRep(m.username(), m.firstName(), m.lastName(), blankToNull(m.email()), true,
                List.of(credential));
        URI location = call(() -> admin().post().uri("/users").contentType(MediaType.APPLICATION_JSON).body(rep)
                .retrieve().toBodilessEntity().getHeaders().getLocation());
        String id = location.getPath().substring(location.getPath().lastIndexOf('/') + 1);
        setRole(id, m.role());
        return get(id);
    }

    @Override
    public Member update(String id, MemberChange c) {
        UserRep current = user(id);
        var rep = new UserRep(id, current.username(), c.firstName(), c.lastName(), blankToNull(c.email()), c.enabled(),
                current.createdTimestamp(), null);
        call(() -> admin().put().uri("/users/{id}", id).contentType(MediaType.APPLICATION_JSON).body(rep)
                .retrieve().toBodilessEntity());
        setRole(id, c.role());
        return get(id);
    }

    @Override
    public void setPassword(String id, String password, boolean temporary) {
        call(() -> admin().put().uri("/users/{id}/reset-password", id).contentType(MediaType.APPLICATION_JSON)
                .body(new CredentialRep("password", password, temporary)).retrieve().toBodilessEntity());
    }

    @Override
    public void delete(String id) {
        call(() -> admin().delete().uri("/users/{id}", id).retrieve().toBodilessEntity());
    }

    private Member get(String id) {
        List<RoleRep> mapped = call(() -> admin().get().uri("/users/{id}/role-mappings/realm", id)
                .retrieve().body(ROLES));
        Role role = RANK.stream()
                .filter(r -> mapped.stream().anyMatch(rep -> rep.name().equals(r.keycloakName())))
                .findFirst().orElse(null);
        return member(user(id), role);
    }

    private UserRep user(String id) {
        return call(() -> admin().get().uri("/users/{id}", id).retrieve().body(UserRep.class));
    }

    /** Leaves the person with exactly {@code role} among the platform's roles (others untouched). */
    private void setRole(String id, Role role) {
        List<RoleRep> mapped = call(() -> admin().get().uri("/users/{id}/role-mappings/realm", id)
                .retrieve().body(ROLES));
        List<RoleRep> remove = mapped.stream()
                .filter(r -> Role.fromKeycloakName(r.name()).filter(x -> x != role).isPresent())
                .toList();
        if (!remove.isEmpty()) {
            call(() -> admin().method(org.springframework.http.HttpMethod.DELETE)
                    .uri("/users/{id}/role-mappings/realm", id).contentType(MediaType.APPLICATION_JSON).body(remove)
                    .retrieve().toBodilessEntity());
        }
        if (role != null && mapped.stream().noneMatch(r -> r.name().equals(role.keycloakName()))) {
            RoleRep rep = roleReps.computeIfAbsent(role, r -> call(() -> admin().get()
                    .uri("/roles/{name}", r.keycloakName()).retrieve().body(RoleRep.class)));
            call(() -> admin().post().uri("/users/{id}/role-mappings/realm", id)
                    .contentType(MediaType.APPLICATION_JSON).body(List.of(rep)).retrieve().toBodilessEntity());
        }
    }

    /** A request to the realm's admin API, with a fresh token. */
    private RestClient admin() {
        String bearer = token();
        String base = "/admin/realms/" + properties.realm();
        return http.mutate()
                .baseUrl(properties.url() + base)
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + bearer)
                .build();
    }

    private synchronized String token() {
        if (token != null && clock.instant().isBefore(tokenExpires)) {
            return token;
        }
        var form = new LinkedMultiValueMap<String, String>();
        form.add("grant_type", "client_credentials");
        form.add("client_id", properties.clientId());
        form.add("client_secret", properties.clientSecret());
        TokenRep t = call(() -> http.post()
                .uri("/realms/{realm}/protocol/openid-connect/token", properties.realm())
                .contentType(MediaType.APPLICATION_FORM_URLENCODED).body(form).retrieve().body(TokenRep.class));
        token = t.access_token();
        tokenExpires = clock.instant().plusSeconds(Math.max(10, t.expires_in() - 30));
        return token;
    }

    /** Keycloak's errors as messages for the person managing the team. */
    private static <T> T call(java.util.function.Supplier<T> request) {
        try {
            return request.get();
        } catch (RestClientResponseException e) {
            int status = e.getStatusCode().value();
            String body = e.getResponseBodyAsString();
            if (status == 409) {
                throw new TeamException(409, body.contains("email")
                        ? "Já existe uma pessoa com esse e-mail." : "Já existe uma pessoa com esse usuário.");
            }
            if (status == 404) {
                throw new TeamException(404, "Pessoa não encontrada.");
            }
            if (status == 400 && body.contains("invalidPassword")) {
                throw new TeamException(400, "A senha não atende às regras de senha do Keycloak.");
            }
            if (status == 400) {
                throw new TeamException(400, "O Keycloak recusou os dados: " + body);
            }
            if (status == 401 || status == 403) {
                throw new TeamException(503, "O servidor não tem permissão para gerenciar a equipe no Keycloak.");
            }
            throw new TeamException(502, "O Keycloak respondeu com erro " + status + ".");
        } catch (org.springframework.web.client.ResourceAccessException e) {
            throw new TeamException(503, "O Keycloak não respondeu.");
        }
    }

    private static Member member(UserRep u, Role role) {
        return new Member(u.id(), u.username(), u.firstName(), u.lastName(), u.email(), u.enabled(), role,
                u.createdTimestamp() == null ? null : Instant.ofEpochMilli(u.createdTimestamp()));
    }

    private static String displayName(Member m) {
        String name = String.join(" ", Arrays.stream(new String[] {m.firstName(), m.lastName()})
                .filter(s -> s != null && !s.isBlank()).toList());
        return name.isBlank() ? m.username() : name;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    record UserRep(String id, String username, String firstName, String lastName, String email, boolean enabled,
            Long createdTimestamp, String serviceAccountClientId) {}

    record NewUserRep(String username, String firstName, String lastName, String email, boolean enabled,
            List<CredentialRep> credentials) {}

    record CredentialRep(String type, String value, boolean temporary) {}

    record RoleRep(String id, String name) {}

    record TokenRep(String access_token, long expires_in) {}
}
