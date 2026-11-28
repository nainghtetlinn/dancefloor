# Dancefloor

A browser-based rhythm and pose-matching dance game where players follow choreographed tracks using their webcam, and creators record and publish tracks.

## Language

**Track**:
A published song and its paired choreography data (`audioUrl`, `choreographyUrl`, `duration`, `keyPosesCount`) that a player can select and play.
_Avoid_: Song, level, stage, beatmap

**Track Duration**:
The playable length of a Track from `0` to the final recorded choreography pose timestamp, rather than the raw length of the underlying audio file.
_Avoid_: Audio length, song duration

**Key Pose**:
A milestone body-pose frame in a track's choreography used to evaluate player timing and form.
_Avoid_: Keyframe, checkpoint, move

**Key Pose Cue**:
The approaching right-to-left visual prompt on the stage that previews an upcoming Key Pose and triggers as its timestamp arrives.
_Avoid_: Cue card, prompt, marker

**Player**:
A guest or signed-in person using the player-facing routes (`/`, `/tracks`, `/play/[id]`) to browse and dance to published tracks.
_Avoid_: User, dancer, client

**Creator**:
An authenticated user on `/admin` who records, edits, and publishes tracks.
_Avoid_: Admin, author, editor

**Play Stage**:
The full-viewport gameplay area on `/play/[id]` where a Player watches choreography and performs a Track.
_Avoid_: Game screen, player canvas

**Cue Lane**:
The lower horizontal band of the Play Stage where upcoming Key Pose Cues travel right-to-left toward the hit-zone target.
_Avoid_: Cue track, timeline, prompt bar
