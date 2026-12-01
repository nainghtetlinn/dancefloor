const WAV_HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2; // 16-bit PCM
const BITS_PER_SAMPLE = 16;

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function floatToInt16(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const clamped = Math.max(-1, Math.min(1, sample));
  return clamped < 0
    ? Math.round(clamped * 0x8000)
    : Math.round(clamped * 0x7fff);
}

/**
 * Slices decoded PCM channel buffers to `[0, endTimeSeconds]` and encodes them
 * as a 16-bit little-endian PCM WAV `ArrayBuffer`.
 *
 * - Truncates at `Math.floor(endTimeSeconds * sampleRate)` samples when
 *   `0 < endTimeSeconds < decodedDuration`.
 * - Preserves the full audio when `endTimeSeconds <= 0`, non-finite, or `>= decodedDuration`.
 */
export function trimAudioToWav(
  channels: readonly Float32Array[],
  sampleRate: number,
  endTimeSeconds: number,
): ArrayBuffer {
  if (channels.length === 0) {
    throw new RangeError("At least one audio channel is required.");
  }
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError("sampleRate must be a positive finite number.");
  }

  const numChannels = channels.length;
  const safeSampleRate = Math.round(sampleRate);
  let totalSamples = channels[0].length;
  for (let ch = 1; ch < numChannels; ch++) {
    if (channels[ch].length < totalSamples) {
      totalSamples = channels[ch].length;
    }
  }

  const numSamples =
    !Number.isFinite(endTimeSeconds) || endTimeSeconds <= 0
      ? totalSamples
      : Math.min(totalSamples, Math.floor(endTimeSeconds * safeSampleRate));

  const dataSize = numSamples * numChannels * BYTES_PER_SAMPLE;
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataSize);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, WAV_HEADER_BYTES - 8 + dataSize, true);
  writeAscii(view, 8, "WAVE");

  // fmt sub-chunk
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 = PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, safeSampleRate, true);
  view.setUint32(28, safeSampleRate * numChannels * BYTES_PER_SAMPLE, true); // ByteRate
  view.setUint16(32, numChannels * BYTES_PER_SAMPLE, true); // BlockAlign
  view.setUint16(34, BITS_PER_SAMPLE, true);

  // data sub-chunk
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  // Interleaved 16-bit signed PCM samples
  let offset = WAV_HEADER_BYTES;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      view.setInt16(offset, floatToInt16(channels[ch][i]), true);
      offset += BYTES_PER_SAMPLE;
    }
  }

  return buffer;
}
