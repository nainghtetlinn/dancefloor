import assert from "node:assert/strict";
import test from "node:test";
import { trimAudioToWav } from "./audio-trim";

// --- WAV header helpers ---
function readUint32LE(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}
function readUint16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}
function readString(view: DataView, offset: number, length: number): string {
  let s = "";
  for (let i = 0; i < length; i++) {
    s += String.fromCharCode(view.getUint8(offset + i));
  }
  return s;
}

test("trimAudioToWav truncates mono audio at exact sample boundary", () => {
  const sampleRate = 44100;
  const totalSamples = 44100; // 1 second of audio
  const channel = new Float32Array(totalSamples);
  // Fill with a ramp: 0, 1/totalSamples, 2/totalSamples, ...
  for (let i = 0; i < totalSamples; i++) {
    channel[i] = i / totalSamples;
  }

  // Trim to 0.5 seconds → expect 22050 samples
  const endTime = 0.5;
  const result = trimAudioToWav([channel], sampleRate, endTime);
  const view = new DataView(result);

  // Valid RIFF header
  assert.equal(readString(view, 0, 4), "RIFF");
  assert.equal(readString(view, 8, 4), "WAVE");
  assert.equal(readString(view, 12, 4), "fmt ");
  assert.equal(readString(view, 36, 4), "data");

  // Channel count
  const numChannels = readUint16LE(view, 22);
  assert.equal(numChannels, 1);

  // Sample rate
  assert.equal(readUint32LE(view, 24), sampleRate);

  // Bits per sample
  assert.equal(readUint16LE(view, 34), 16);

  // Data chunk size = numSamples × numChannels × 2 bytes
  const expectedSamples = Math.floor(endTime * sampleRate); // 22050
  const expectedDataSize = expectedSamples * 1 * 2;
  assert.equal(readUint32LE(view, 40), expectedDataSize);

  // Total file size = 44 header + data
  assert.equal(result.byteLength, 44 + expectedDataSize);

  // RIFF chunk size = file size - 8
  assert.equal(readUint32LE(view, 4), result.byteLength - 8);
});

test("trimAudioToWav interleaves stereo channels correctly", () => {
  const sampleRate = 8000;
  const totalSamples = 8000; // 1 second
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  // Left channel: all 0.5, Right channel: all -0.5
  left.fill(0.5);
  right.fill(-0.5);

  const endTime = 0.25; // 2000 samples
  const result = trimAudioToWav([left, right], sampleRate, endTime);
  const view = new DataView(result);

  const numChannels = readUint16LE(view, 22);
  assert.equal(numChannels, 2);

  const expectedSamples = Math.floor(endTime * sampleRate); // 2000
  const expectedDataSize = expectedSamples * 2 * 2; // 2 channels × 2 bytes
  assert.equal(readUint32LE(view, 40), expectedDataSize);

  // Verify interleaving: first pair should be left sample then right sample
  // 0.5 as 16-bit PCM: Math.round(0.5 * 32767) = 16384 (0x4000)
  // -0.5 as 16-bit PCM: Math.round(-0.5 * 32768) = -16384 (0xC000 as signed)
  const firstLeft = view.getInt16(44, true);
  const firstRight = view.getInt16(46, true);
  assert.equal(firstLeft, Math.round(0.5 * 32767));
  assert.equal(firstRight, Math.round(-0.5 * 32768));
});

test("trimAudioToWav returns full audio when endTime >= decoded duration", () => {
  const sampleRate = 1000;
  const totalSamples = 1000; // 1 second
  const channel = new Float32Array(totalSamples);
  channel.fill(0.25);

  // endTime equals duration
  const result = trimAudioToWav([channel], sampleRate, 1.0);
  const view = new DataView(result);
  const dataSize = readUint32LE(view, 40);
  assert.equal(dataSize, totalSamples * 1 * 2);

  // endTime exceeds duration
  const result2 = trimAudioToWav([channel], sampleRate, 5.0);
  const view2 = new DataView(result2);
  assert.equal(readUint32LE(view2, 40), totalSamples * 1 * 2);
});

test("trimAudioToWav returns full audio when endTime <= 0", () => {
  const sampleRate = 1000;
  const totalSamples = 500;
  const channel = new Float32Array(totalSamples);
  channel.fill(0.1);

  const result = trimAudioToWav([channel], sampleRate, 0);
  const view = new DataView(result);
  assert.equal(readUint32LE(view, 40), totalSamples * 1 * 2);

  const result2 = trimAudioToWav([channel], sampleRate, -1);
  const view2 = new DataView(result2);
  assert.equal(readUint32LE(view2, 40), totalSamples * 1 * 2);
});
