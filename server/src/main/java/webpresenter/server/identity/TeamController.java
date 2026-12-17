package webpresenter.server.identity;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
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
import webpresenter.server.identity.TeamDirectory.Member;
import webpresenter.server.identity.TeamDirectory.MemberChange;
import webpresenter.server.identity.TeamDirectory.NewMember;
import webpresenter.server.identity.TeamDirectory.TeamException;

/**
 * The team: who can sign in and with which role. Administrators only. An administrator cannot
 * take away their own access (role, sign-in, account), so the platform always keeps one.
 */
@RestController
@RequestMapping("/api/team/members")
@PreAuthorize("hasRole('ADMIN')")
class TeamController {

    private final TeamDirectory team;

    TeamController(TeamDirectory team) {
        this.team = team;
    }

    @GetMapping
    List<Member> list() {
        return team.members();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Member create(@Valid @RequestBody CreateRequest r) {
        return team.create(new NewMember(r.username().trim().toLowerCase(), r.firstName().trim(), r.lastName().trim(),
                r.email(), r.role(), r.password()));
    }

    @PutMapping("/{id}")
    Member update(@PathVariable String id, @Valid @RequestBody UpdateRequest r, Authentication me) {
        if (isMe(id, me) && (r.role() != Role.ADMIN || !r.enabled())) {
            throw new TeamException(409, "Você não pode tirar o seu próprio acesso de administrador.");
        }
        return team.update(id, new MemberChange(r.firstName().trim(), r.lastName().trim(), r.email(), r.role(),
                r.enabled()));
    }

    @PutMapping("/{id}/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void password(@PathVariable String id, @Valid @RequestBody PasswordRequest r) {
        team.setPassword(id, r.password(), r.temporary());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String id, Authentication me) {
        if (isMe(id, me)) {
            throw new TeamException(409, "Você não pode excluir a sua própria conta.");
        }
        team.delete(id);
    }

    @ExceptionHandler(TeamException.class)
    ResponseEntity<ProblemDetail> failed(TeamException e) {
        return ResponseEntity.status(e.status()).body(ProblemDetail.forStatusAndDetail(
                HttpStatus.valueOf(e.status()), e.getMessage()));
    }

    /** The signed-in person: the token's subject is the Keycloak user id. */
    private static boolean isMe(String id, Authentication me) {
        return me instanceof org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken jwt
                && id.equals(jwt.getToken().getSubject());
    }

    record CreateRequest(
            @NotBlank @Pattern(regexp = "[A-Za-z0-9._-]{3,40}", message = "use de 3 a 40 letras, números, ponto, hífen ou sublinhado") String username,
            @NotBlank @Size(max = 80) String firstName,
            @NotBlank @Size(max = 80) String lastName,
            @Email @Size(max = 120) String email,
            @NotNull Role role,
            @NotBlank @Size(min = 8, max = 120) String password) {}

    record UpdateRequest(
            @NotBlank @Size(max = 80) String firstName,
            @NotBlank @Size(max = 80) String lastName,
            @Email @Size(max = 120) String email,
            @NotNull Role role,
            boolean enabled) {}

    record PasswordRequest(@NotBlank @Size(min = 8, max = 120) String password, boolean temporary) {}
}
