# Dancefloor

A browser-based rhythm and pose-matching dance game where players follow choreographed tracks using their webcam, and creators record and publish tracks.

## Language

**Track**:
A published song and its paired choreography data (`audioUrl`, `choreographyUrl`, `duration`, `keyPosesCount`) that a player can select and play.
_Avoid_: Song, level, stage, beatmap

**Key Pose**:
A milestone body-pose frame in a track's choreography used to evaluate player timing and form.
_Avoid_: Keyframe, checkpoint, move

**Player**:
A guest or signed-in person using the player-facing routes (`/`, `/tracks`, `/play/[id]`) to browse and dance to published tracks.
_Avoid_: User, dancer, client

**Creator**:
An authenticated user on `/admin` who records, edits, and publishes tracks.
_Avoid_: Admin, author, editor
