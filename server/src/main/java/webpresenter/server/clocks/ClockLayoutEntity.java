package webpresenter.server.clocks;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** The clock's place and look on one background image (fractions of the screen; see the protocol's ClockLayout). */
@Entity
@Table(name = "clock_layout")
class ClockLayoutEntity {

    @Id
    @Column(name = "media_id")
    private UUID mediaId;

    private double x;
    private double y;
    private double width;
    private double size;

    @Column(nullable = false)
    private String color;

    @Column(name = "show_date", nullable = false)
    private boolean showDate;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected ClockLayoutEntity() {
    }

    ClockLayoutEntity(UUID mediaId) {
        this.mediaId = mediaId;
    }

    void update(double x, double y, double width, double size, String color, boolean showDate, Instant now) {
        this.x = x;
        this.y = y;
        this.width = width;
        this.size = size;
        this.color = color;
        this.showDate = showDate;
        this.updatedAt = now;
    }

    UUID mediaId() { return mediaId; }
    double x() { return x; }
    double y() { return y; }
    double width() { return width; }
    double size() { return size; }
    String color() { return color; }
    boolean showDate() { return showDate; }
}
