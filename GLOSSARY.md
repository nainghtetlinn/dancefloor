# Domain Glossary

## Take
A single recorded motion capture pass comprising timestamped audio and sequential skeletal frames. A take may contain zero or more key poses.

## Key Pose
A designated frame within a Take marked as a choreographic milestone for alignment, dancer guidance, and pose matching.

## Take Editor Session
The active editing lifecycle of a Take's skeletal frames. Encapsulates working draft state, keypoint coordinate modifications, confidence score adjustments, active selection, tool modes (drag vs. remove), and commit/revert boundaries.

## Timeline Transport
The playback and clock synchronization seam that coordinates audio playback state (play, pause, seek), current time, and boundary events between user scrubbing, frame interpolation loops, and audio hardware.
