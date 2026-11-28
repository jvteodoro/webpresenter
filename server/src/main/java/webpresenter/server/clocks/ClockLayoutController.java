package webpresenter.server.clocks;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import webpresenter.server.clocks.ClockLayouts.ClockLayoutView;

/** Where the clock sits on a background image. Everyone signed in reads; editors save. */
@RestController
@RequestMapping("/api/clock-layouts")
class ClockLayoutController {

    private static final String CAN_EDIT = "hasAnyRole('ADMIN', 'AV_TECHNICIAN', 'WORSHIP_LEADER')";

    private final ClockLayoutService layouts;

    ClockLayoutController(ClockLayoutService layouts) {
        this.layouts = layouts;
    }

    @GetMapping("/{mediaId}")
    ClockLayoutView get(@PathVariable UUID mediaId) {
        return layouts.get(mediaId);
    }

    @PutMapping("/{mediaId}")
    @PreAuthorize(CAN_EDIT)
    ClockLayoutView save(@PathVariable UUID mediaId, @RequestBody ClockLayoutView layout) {
        return layouts.save(mediaId, layout);
    }

    @ExceptionHandler(ClockLayoutService.InvalidClockException.class)
    ProblemDetail invalid(RuntimeException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
    }
}
