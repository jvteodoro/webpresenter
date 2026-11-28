package webpresenter.server.clocks;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface ClockLayoutRepository extends JpaRepository<ClockLayoutEntity, UUID> {}
