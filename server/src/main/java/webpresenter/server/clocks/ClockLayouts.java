package webpresenter.server.clocks;

import java.util.Optional;
import java.util.UUID;

/** Clock layouts for other modules (the devices present them). */
public interface ClockLayouts {

    /** The layout saved for a background image, or empty when none was saved (the clock stays centred). */
    Optional<ClockLayoutView> find(UUID backgroundMediaId);

    /**
     * A clock's place and look on a background image, as fractions of the screen (see the protocol's
     * ClockLayout). {@code saved} is false for the defaults shown before a layout is saved.
     */
    record ClockLayoutView(double x, double y, double width, double size, String color, boolean showDate, boolean saved) {}
}
