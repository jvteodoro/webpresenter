-- The script of an event: a rich text document (ProseMirror JSON) with the narration and cues
-- (scenes, songs, media, background music…). Its cues and narrations become the event's items.
CREATE TABLE event_script (
    event_id   uuid PRIMARY KEY REFERENCES planned_event (id) ON DELETE CASCADE,
    content    jsonb        NOT NULL,
    version    bigint       NOT NULL,
    updated_at timestamptz  NOT NULL,
    updated_by varchar(200) NOT NULL
);

-- Items kept by the script (its order and content are edited there, not in the event).
ALTER TABLE planned_event_item ADD COLUMN from_script boolean NOT NULL DEFAULT false;

-- NARRATION: a stretch of the script read aloud; "label" holds its first words.
ALTER TABLE planned_event_item DROP CONSTRAINT planned_event_item_type_check;
ALTER TABLE planned_event_item ADD CONSTRAINT planned_event_item_type_check
    CHECK (type IN ('MEDIA', 'SLIDE', 'SONG', 'SCENE', 'CLOCK', 'TIMER', 'SLOT', 'NARRATION'));
