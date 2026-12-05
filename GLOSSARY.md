# Dancefloor

A browser-based rhythm and pose-matching dance game where players follow choreographed tracks using their webcam, and creators record and publish tracks.

## Language

**Track**:
A song and its paired choreography data (`audioUrl`, `choreographyUrl`, `duration`, `keyPosesCount`) in either `draft` or `published` status; only `published` Tracks are selectable by a Player.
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

**Frame Snapshot**:
An ephemeral, client-only webcam still image captured alongside a recorded pose frame so a Creator can align keypoints in the studio Editor, never persisted or uploaded.
_Avoid_: Video frame, reference photo, frame capture, screenshot

**Player**:
A guest or signed-in person using the player-facing routes (`/`, `/tracks`, `/play/[id]`) to browse and dance to published tracks.
_Avoid_: User, dancer, client

**Artist**:
The performer or musician credited for a Track's audio recording, distinct from the Creator who choreographed the Track.
_Avoid_: Track creator, mapper

**Creator**:
An authenticated user on `/studio` who records, edits, publishes, and manages up to three of their own Tracks, distinct from the song's Artist.
_Avoid_: Account, author, editor

**Admin**:
A privileged user on `/admin` who moderates and manages all Creators' Tracks and is exempt from the three-Track limit.
_Avoid_: Moderator, superuser

**Play Stage**:
The full-viewport gameplay area on `/play/[id]` where a Player watches choreography and performs a Track.
_Avoid_: Game screen, player canvas

**Main Stage**:
The centered choreography region of the Play Stage where the Track's choreographed pose is rendered.
_Avoid_: Dance area, skeleton box

**Stage Floor**:
The perspective floor pad beneath the Main Stage that anchors the Player's view of the choreography.
_Avoid_: Dance pad, stage mat

**Stage Lighting**:
The ambient spotlight beams and glow framing the Main Stage.
_Avoid_: Lightning, stage beams

**Camera Monitor**:
The compact live webcam preview on the Play Stage where a Player verifies their camera framing without a pose overlay.
_Avoid_: Webcam pip, self-view, camera box

**Practice Mode**:
Playing a Track on the Play Stage without MoveNet scoring (due to no active webcam or an unavailable MoveNet model)—keeping the Main Stage choreography and Cue Lane visible while hiding Pose Score and Pose Judgment pop-ups, and hiding the Camera Monitor when no webcam is active.
_Avoid_: No-camera mode, fallback mode, preview mode

**Cue Lane**:
The lower horizontal band overlaid on the Play Stage where upcoming Key Pose Cues travel right-to-left toward the Hit-Zone.
_Avoid_: Cue track, timeline, prompt bar

**Hit-Zone**:
The target position in the Cue Lane where an approaching Key Pose Cue arrives and triggers at its timestamp.
_Avoid_: Target ring, strike zone, receptor

**Evaluation Window**:
The time window (`[t - 100ms, t + 100ms]`) around a Key Pose timestamp during which the Player's live pose is sampled and scored.
_Avoid_: Detection window, grace period, hit window

**Pose Score**:
The normalized `0–100` similarity score for a single Key Pose, equal to the highest score achieved across its Evaluation Window.
_Avoid_: Frame score, accuracy, match score

**Pose Judgment**:
The feedback tier (`Perfect!`, `Nice!`, `Good!`, `Okay!`, `Miss!`) awarded for a Key Pose based on its Pose Score.
_Avoid_: Rating, grade, feedback text
