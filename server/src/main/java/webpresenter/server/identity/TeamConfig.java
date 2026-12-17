package webpresenter.server.identity;

import java.time.Clock;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;

/** Team management over Keycloak; without a client secret the team page says it is not set up. */
@Configuration
@EnableConfigurationProperties(TeamConfig.KeycloakAdminProperties.class)
class TeamConfig {

    @Bean
    TeamDirectory teamDirectory(KeycloakAdminProperties properties) {
        return properties.configured() ? new KeycloakTeamDirectory(RestClient.builder(), properties, Clock.systemUTC())
                : new Unconfigured();
    }

    /**
     * @param url Keycloak's base address as the server reaches it (with {@code /auth} in production)
     * @param clientSecret secret of the {@code webpresenter-team} client; blank: team management is off
     */
    @ConfigurationProperties("webpresenter.keycloak-admin")
    record KeycloakAdminProperties(String url, String realm, String clientId, String clientSecret) {
        KeycloakAdminProperties {
            url = url == null ? "" : url.replaceAll("/+$", "");
            realm = realm == null || realm.isBlank() ? "webpresenter" : realm;
            clientId = clientId == null || clientId.isBlank() ? "webpresenter-team" : clientId;
        }

        boolean configured() {
            return !url.isBlank() && clientSecret != null && !clientSecret.isBlank();
        }
    }

    private static final class Unconfigured implements TeamDirectory {
        private static TeamException off() {
            return new TeamException(503, "A gestão de equipe não está configurada no servidor.");
        }

        @Override
        public List<Member> members() {
            throw off();
        }

        @Override
        public Member create(NewMember member) {
            throw off();
        }

        @Override
        public Member update(String id, MemberChange change) {
            throw off();
        }

        @Override
        public void setPassword(String id, String password, boolean temporary) {
            throw off();
        }

        @Override
        public void delete(String id) {
            throw off();
        }
    }
}
