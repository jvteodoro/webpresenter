-- Where the clock sits on a background image, and how it looks (fractions of the screen; see ClockLayout).
CREATE TABLE clock_layout (
    media_id   uuid PRIMARY KEY REFERENCES media_asset (id) ON DELETE CASCADE,
    x          double precision NOT NULL CHECK (x BETWEEN 0 AND 1),
    y          double precision NOT NULL CHECK (y BETWEEN 0 AND 1),
    width      double precision NOT NULL CHECK (width > 0 AND width <= 1),
    size       double precision NOT NULL CHECK (size > 0 AND size <= 1),
    color      varchar(7)       NOT NULL CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
    show_date  boolean          NOT NULL,
    updated_at timestamptz      NOT NULL
);
