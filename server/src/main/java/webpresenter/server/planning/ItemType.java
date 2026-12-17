package webpresenter.server.planning;

public enum ItemType {
    /** A library file (video, audio or image). */
    MEDIA,
    /** Text rendered by the player. */
    SLIDE,
    /** A song: lyrics over a background, with or without one of its recordings. */
    SONG,
    /**
     * Not presented: starts a scene, the group of the items after it (until the next scene), with
     * a name, planned times and background music.
     */
    SCENE,
    /** A full-screen clock (local time of the player). */
    CLOCK,
    /** A countdown to a target (scene end, a time, or a duration), with sound signals. */
    TIMER,
    /**
     * Not presented: a variable slot of a liturgy template ("Hino escola sabatina 1"), to be
     * replaced by the item chosen for this event.
     */
    SLOT,
    /**
     * A stretch of the event's script read aloud: a plain background on the output, with
     * background music. Comes from the script (see {@link ScriptPlan}), never added by hand.
     */
    NARRATION
}
