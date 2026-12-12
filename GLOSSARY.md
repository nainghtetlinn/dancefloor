# Dancefloor

A browser-based rhythm and pose-matching dance game where players follow green-screen choreographed tracks using their webcam, and an admin authors and publishes tracks.

## Language

**Track**:
A green-screen MP4 dance video (including audio) paired with its Key Poses JSON (`videoUrl`, `choreographyUrl`, `duration`, `keyPosesCount`) in either `draft` or `published` status; only `published` Tracks are selectable by a Player.
_Avoid_: Song, level, stage, beatmap

**Track Duration**:
The playable length of a Track equal to the full duration of its uploaded MP4 video.
_Avoid_: Audio length, song duration

**Key Pose**:
A milestone body-pose frame in a track's choreography used to evaluate player timing and form.
_Avoid_: Keyframe, checkpoint, move

**Key Pose Cue**:
The approaching right-to-left visual prompt on the stage that previews an upcoming Key Pose and triggers as its timestamp arrives.
_Avoid_: Cue card, prompt, marker

**Player**:
An unauthenticated guest using the player-facing routes (`/`, `/tracks`, `/play/[id]`) to browse and dance to published tracks.
_Avoid_: User, dancer, client

**Artist**:
The performer or musician credited for a Track's music/dance video, distinct from the Admin who publishes the Track.
_Avoid_: Track creator, mapper

**Admin**:
The single authenticated operator on `/studio` who uploads green-screen Track videos, detects and edits Key Poses, and publishes or manages all Tracks.
_Avoid_: Creator, moderator, superuser

**Play Stage**:
The full-viewport gameplay area on `/play/[id]` where a Player watches choreography and performs a Track.
_Avoid_: Game screen, player canvas

**Main Stage**:
The centered choreography region of the Play Stage where the Track's green-screen MP4 video is rendered with its background keyed out, preserving its natural aspect ratio.
_Avoid_: Dance area, skeleton box

**Stage Floor**:
The perspective neon grid floor beneath the Main Stage (beat-reactive on the Play Stage; a compact floor pad in Studio's Track preview) that anchors the view of the choreography.
_Avoid_: Dance pad, stage mat, dancefloor (for the floor surface)

**Stage Wall**:
The night-sky backdrop plane rising behind the Stage Floor on the Play Stage, forming an open two-plane room without side walls or a ceiling.
_Avoid_: Skybox, horizon backdrop, backplate

**Stage Lighting**:
The ambient spotlight beams and glow framing the Main Stage.
_Avoid_: Lightning, stage beams

**Camera Monitor**:
The compact live webcam preview on the Play Stage where a Player verifies their camera framing without a pose overlay.
_Avoid_: Webcam pip, self-view, camera box

**Body Framing**:
The full-screen live camera check on the Play Stage between clicking Play and starting a Track where a Player moves into alignment before playback begins (skipped in Practice Mode).
_Avoid_: Calibration screen, pose gate, setup check

**Framing Silhouette**:
The constant standing half-body or full-body outline centered over the live camera view during Body Framing, with coverage matching whether the Track's Key Poses use lower-body joints.
_Avoid_: Ghost box, target skeleton, guide outline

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
