package webpresenter.server.planning;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/** The script (roteiro) of an event: the document its scenes, narrations and media come from. */
@Entity
@Table(name = "event_script")
class EventScript {

    @Id
    @Column(name = "event_id")
    private UUID eventId;

    /** ProseMirror document, see {@link ScriptPlan}. */
    @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.JSON)
    @Column(nullable = false)
    private String content;

    /** Null until stored: tells Spring Data the entity is new (its id is assigned). */
    @Version
    private Long version;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "updated_by", nullable = false)
    private String updatedBy;

    protected EventScript() {}

    EventScript(UUID eventId) {
        this.eventId = eventId;
    }

    void write(String content, String user, Instant now) {
        this.content = content;
        this.updatedBy = user;
        this.updatedAt = now;
    }

    UUID eventId() { return eventId; }
    String content() { return content; }
    Long version() { return version; }
    Instant updatedAt() { return updatedAt; }
    String updatedBy() { return updatedBy; }
}
