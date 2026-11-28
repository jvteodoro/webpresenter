package webpresenter.server.clocks;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;

import org.junit.jupiter.api.Test;
import webpresenter.server.clocks.ClockLayouts.ClockLayoutView;

class ClockLayoutServiceTest {

    private static ClockLayoutView layout(double x, double y, double width, double size, String color) {
        return new ClockLayoutView(x, y, width, size, color, true, true);
    }

    @Test
    void aLayoutInsideTheScreenIsAccepted() {
        assertDoesNotThrow(() -> ClockLayoutService.validate(layout(0.1, 0.4, 0.8, 0.2, "#ffffff")));
        assertDoesNotThrow(() -> ClockLayoutService.validate(layout(0.0, 0.0, 1.0, 0.5, "#00ff00")));
    }

    @Test
    void aClockOutsideTheScreenIsRefused() {
        assertThrows(ClockLayoutService.InvalidClockException.class,
                () -> ClockLayoutService.validate(layout(1.2, 0.4, 0.1, 0.2, "#ffffff")));
        assertThrows(ClockLayoutService.InvalidClockException.class,
                () -> ClockLayoutService.validate(layout(0.5, 0.4, 0.8, 0.2, "#ffffff"))); // 0.5 + 0.8 > 1
    }

    @Test
    void sizeAndColourMustBeValid() {
        assertThrows(ClockLayoutService.InvalidClockException.class,
                () -> ClockLayoutService.validate(layout(0.1, 0.4, 0.8, 0, "#ffffff")));
        assertThrows(ClockLayoutService.InvalidClockException.class,
                () -> ClockLayoutService.validate(layout(0.1, 0.4, 0.8, 0.2, "white")));
    }
}
