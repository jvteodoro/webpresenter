package webpresenter.server.planning;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** The script of an event. Everyone signed in can read it; those who edit events write it. */
@RestController
@RequestMapping("/api/events/{id}/script")
class ScriptController {

    private final ScriptService scripts;

    ScriptController(ScriptService scripts) {
        this.scripts = scripts;
    }

    @GetMapping
    ScriptView get(@PathVariable UUID id) {
        return ScriptView.of(scripts.get(id));
    }

    @PutMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'AV_TECHNICIAN', 'WORSHIP_LEADER')")
    ScriptView save(@PathVariable UUID id, @Valid @RequestBody SaveRequest request, Authentication user) {
        return ScriptView.of(scripts.save(id, request.content(), request.version(), user.getName()));
    }

    /** @param version the version being replaced; null for the first one */
    record SaveRequest(@NotNull JsonNode content, Long version) {}

    record ScriptView(UUID eventId, String title, Instant startsAt, boolean current, JsonNode content, Long version,
            Instant updatedAt, String updatedBy, List<ScriptService.Segment> segments) {

        static ScriptView of(ScriptService.Script s) {
            return new ScriptView(s.event().id(), s.event().title(), s.event().startsAt(), s.event().current(),
                    s.content(), s.version(), s.updatedAt(), s.updatedBy(), s.segments());
        }
    }

    @ExceptionHandler(PlanningService.NotFoundException.class)
    ProblemDetail notFound(RuntimeException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(PlanningService.InvalidRequestException.class)
    ProblemDetail invalid(RuntimeException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
    }

    /** Also two first versions, or an event edit, arriving at the same time. */
    @ExceptionHandler({ScriptService.ScriptConflictException.class,
            org.springframework.orm.ObjectOptimisticLockingFailureException.class,
            org.springframework.dao.DataIntegrityViolationException.class})
    ProblemDetail conflict(RuntimeException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "the script was changed by someone else; reload it before saving");
    }
}
