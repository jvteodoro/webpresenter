package webpresenter.server.identity;

import java.time.Instant;
import java.util.List;

/**
 * The people who can sign in (Keycloak's users of the realm), each with one {@link Role}.
 * Implemented over Keycloak's admin API ({@link KeycloakTeamDirectory}); replaced in tests.
 */
public interface TeamDirectory {

    List<Member> members();

    /** Creates the person with a temporary password, changed at the first sign-in. */
    Member create(NewMember member);

    Member update(String id, MemberChange change);

    /** Sets a password; a temporary one must be changed at the next sign-in. */
    void setPassword(String id, String password, boolean temporary);

    void delete(String id);

    /**
     * @param role the person's role (the highest, when Keycloak has several); null: none, the
     *     person signs in but sees nothing
     */
    record Member(String id, String username, String firstName, String lastName, String email, boolean enabled,
            Role role, Instant createdAt) {}

    record NewMember(String username, String firstName, String lastName, String email, Role role,
            String temporaryPassword) {}

    record MemberChange(String firstName, String lastName, String email, Role role, boolean enabled) {}

    /** The request cannot be done as asked (a taken username or e-mail, a rejected password…). */
    class TeamException extends RuntimeException {
        private final int status;

        public TeamException(int status, String message) {
            super(message);
            this.status = status;
        }

        public int status() {
            return status;
        }
    }
}
