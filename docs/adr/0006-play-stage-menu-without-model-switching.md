# Play Stage Menu Without Mid-Session Model Switching

Status: accepted

Opening the full `SettingsModal` from the Play Stage allowed a Player to switch the MoveNet model (`lightning` / `thunder`) or camera device mid-session and close the dialog before asynchronous loading settled—leaving pose detection in an inconsistent or Practice-Mode-fallback state over poor networks. We decided to remove `SettingsModal` from Play Stage and expose only lightweight, instant settings (Audio: `Music Volume`, `UI Sound Effects`, `Mute`; and `Mirror Camera`) inside `MenuDialog`, while keeping MoveNet model, confidence threshold, target FPS, and camera device selection in the `(client)` navbar `SettingsModal` for pre-session setup.

## Considered Options

- **Block dialog close or show a loading gate inside Play Stage `SettingsModal`**: Pause or block Play Stage until a newly selected MoveNet model finishes downloading. Rejected because it stalls gameplay on slow connections and complicates session state recovery if loading fails or is cancelled.
- **Play Stage `MenuDialog` with instant-only settings (chosen)**: Keep Play Stage setup (`cameraDeviceId`, `moveNetModel`) fixed once the stage loads, and restrict in-stage adjustments to controls that apply synchronously without re-initializing hardware or ML models.

## Consequences

- `PlayHud` exposes a single Menu/Pause button that opens `MenuDialog` in both `pre-play` (Audio, `Mirror Camera`, `Back to Tracks`) and `paused` (`Resume`, `Restart`, Audio, `Mirror Camera`, `Back to Tracks`).
- Players who want to switch MoveNet models, camera devices, confidence threshold, or target FPS must do so from the `(client)` navbar `SettingsModal` before entering `/play/[id]`.
