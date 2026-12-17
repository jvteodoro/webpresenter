package webpresenter.server.planning;

import java.util.Set;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface EventScriptRepository extends JpaRepository<EventScript, UUID> {

    /** Events that have a script. */
    @Query("select s.eventId from EventScript s")
    Set<UUID> findAllEventIds();
}
