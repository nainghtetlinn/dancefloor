import assert from "node:assert/strict";
import test from "node:test";

const storageMap = new Map<string, string>();

const mockLocalStorage: Storage = {
  get length() {
    return storageMap.size;
  },
  clear() {
    storageMap.clear();
  },
  getItem(key: string) {
    return storageMap.get(key) ?? null;
  },
  key(index: number) {
    return Array.from(storageMap.keys())[index] ?? null;
  },
  removeItem(key: string) {
    storageMap.delete(key);
  },
  setItem(key: string, value: string) {
    storageMap.set(key, value);
  },
};

Object.defineProperty(globalThis, "localStorage", {
  value: mockLocalStorage,
  configurable: true,
});

const getStore = () => import("./useSettingsStore");

test("useSettingsStore persists all eight settings fields including threshold and targetFps", async () => {
  const { DEFAULT_SETTINGS, useSettingsStore } = await getStore();
  storageMap.clear();
  useSettingsStore.getState().resetSettings();

  useSettingsStore.getState().updateSettings({
    cameraDeviceId: "cam-123",
    mirrorCamera: false,
    musicVolume: 45,
    sfxVolume: 25,
    muted: true,
    moveNetModel: "thunder",
    threshold: 0.55,
    targetFps: 60,
  });

  const raw = storageMap.get("dancefloor-settings");
  assert.ok(raw, "expected persisted settings entry in localStorage");

  const parsed = JSON.parse(raw) as {
    state: Record<string, unknown>;
    version: number;
  };

  assert.deepEqual(parsed.state, {
    cameraDeviceId: "cam-123",
    mirrorCamera: false,
    musicVolume: 45,
    sfxVolume: 25,
    muted: true,
    moveNetModel: "thunder",
    threshold: 0.55,
    targetFps: 60,
  });

  // Simulate reload by resetting in-memory state, restoring persisted payload, and rehydrating
  useSettingsStore.setState({ ...DEFAULT_SETTINGS });
  storageMap.set("dancefloor-settings", raw);
  await useSettingsStore.persist.rehydrate();

  const rehydrated = useSettingsStore.getState();
  assert.equal(rehydrated.cameraDeviceId, "cam-123");
  assert.equal(rehydrated.mirrorCamera, false);
  assert.equal(rehydrated.musicVolume, 45);
  assert.equal(rehydrated.sfxVolume, 25);
  assert.equal(rehydrated.muted, true);
  assert.equal(rehydrated.moveNetModel, "thunder");
  assert.equal(rehydrated.threshold, 0.55);
  assert.equal(rehydrated.targetFps, 60);
});

test("useSettingsStore resetSettings restores all eight defaults and updates persisted storage", async () => {
  const { DEFAULT_SETTINGS, useSettingsStore } = await getStore();
  storageMap.clear();

  useSettingsStore.getState().updateSettings({
    cameraDeviceId: "cam-999",
    mirrorCamera: false,
    musicVolume: 10,
    sfxVolume: 15,
    muted: true,
    moveNetModel: "lightning",
    threshold: 0.75,
    targetFps: 60,
  });

  useSettingsStore.getState().resetSettings();

  const state = useSettingsStore.getState();
  assert.equal(state.cameraDeviceId, DEFAULT_SETTINGS.cameraDeviceId);
  assert.equal(state.mirrorCamera, DEFAULT_SETTINGS.mirrorCamera);
  assert.equal(state.musicVolume, DEFAULT_SETTINGS.musicVolume);
  assert.equal(state.sfxVolume, DEFAULT_SETTINGS.sfxVolume);
  assert.equal(state.muted, DEFAULT_SETTINGS.muted);
  assert.equal(state.moveNetModel, DEFAULT_SETTINGS.moveNetModel);
  assert.equal(state.threshold, DEFAULT_SETTINGS.threshold);
  assert.equal(state.targetFps, DEFAULT_SETTINGS.targetFps);

  const raw = storageMap.get("dancefloor-settings");
  assert.ok(raw, "expected persisted settings entry after reset");
  const parsed = JSON.parse(raw) as { state: Record<string, unknown> };
  assert.deepEqual(parsed.state, DEFAULT_SETTINGS);
});
