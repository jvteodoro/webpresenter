package webpresenter.server.clocks;

import java.time.Clock;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import webpresenter.server.clocks.ClockLayouts.ClockLayoutView;
import webpresenter.server.library.MediaCatalog;
import webpresenter.server.library.MediaKind;

@Service
class ClockLayoutService implements ClockLayouts {

    private static final Pattern COLOR = Pattern.compile("^#[0-9a-fA-F]{6}$");
    /** Where a new clock starts: centred, a fifth of the screen high. */
    static final ClockLayoutView DEFAULT = new ClockLayoutView(0.1, 0.4, 0.8, 0.2, "#ffffff", true, false);

    private final ClockLayoutRepository repository;
    private final MediaCatalog catalog;
    private final Clock clock;

    ClockLayoutService(ClockLayoutRepository repository, MediaCatalog catalog, java.util.Optional<Clock> clock) {
        this.repository = repository;
        this.catalog = catalog;
        this.clock = clock.orElse(Clock.systemUTC());
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<ClockLayoutView> find(UUID backgroundMediaId) {
        if (backgroundMediaId == null) {
            return Optional.empty();
        }
        return repository.findById(backgroundMediaId).map(l -> new ClockLayoutView(l.x(), l.y(), l.width(), l.size(),
                l.color(), l.showDate(), true));
    }

    /** The layout of a background image: saved, or the defaults. */
    @Transactional(readOnly = true)
    ClockLayoutView get(UUID mediaId) {
        requireImage(mediaId);
        return find(mediaId).orElse(DEFAULT);
    }

    @Transactional
    ClockLayoutView save(UUID mediaId, ClockLayoutView layout) {
        requireImage(mediaId);
        validate(layout);
        ClockLayoutEntity entity = repository.findById(mediaId).orElseGet(() -> new ClockLayoutEntity(mediaId));
        entity.update(layout.x(), layout.y(), layout.width(), layout.size(), layout.color().toLowerCase(java.util.Locale.ROOT),
                layout.showDate(), clock.instant());
        repository.save(entity);
        return find(mediaId).orElseThrow();
    }

    private void requireImage(UUID mediaId) {
        var media = catalog.find(mediaId).orElseThrow(() -> new InvalidClockException("the background image does not exist"));
        if (media.kind() != MediaKind.IMAGE) {
            throw new InvalidClockException("a clock's background is an image");
        }
    }

    static void validate(ClockLayoutView l) {
        if (l.x() < 0 || l.x() > 1 || l.y() < 0 || l.y() > 1) {
            throw new InvalidClockException("the clock must be on the screen");
        }
        if (l.width() <= 0 || l.x() + l.width() > 1.0001) {
            throw new InvalidClockException("the clock's width must fit the screen");
        }
        if (l.size() <= 0 || l.size() > 1) {
            throw new InvalidClockException("the digits' size must be a part of the screen's height");
        }
        if (l.color() == null || !COLOR.matcher(l.color()).matches()) {
            throw new InvalidClockException("the colour must be #rrggbb");
        }
    }

    static class InvalidClockException extends RuntimeException {
        InvalidClockException(String message) {
            super(message);
        }
    }
}
