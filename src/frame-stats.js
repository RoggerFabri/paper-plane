// Frame-time statistics between two status reports: the 95th percentile and how many frames missed 60 and
// 30 fps. Pure; the app feeds it every animation-frame interval in milliseconds.

// Room for the 600 frames of a five-second report at 120 Hz; a longer window keeps the newest.
const CAPACITY = 1024;

export function createFrameStats(capacity = CAPACITY) {
  const samples = new Float32Array(capacity);
  let frames = 0;
  let over16 = 0;
  let over33 = 0;
  return {
    add(ms) {
      samples[frames++ % capacity] = ms;
      // Timestamps come in 0.1 ms steps at best; compare on that grid so a frame on time never counts.
      const tenths = Math.round(ms * 10);
      if (tenths > 167) over16++;
      if (tenths > 333) over33++;
    },
    // Returns the stats gathered since the last call and starts over. p95 is null without frames.
    take() {
      const held = samples.subarray(0, Math.min(frames, capacity)).sort();
      const p95 = held.length ? Math.round(held[Math.ceil(held.length * 0.95) - 1] * 10) / 10 : null;
      const stats = { frames, p95, over16, over33 };
      frames = over16 = over33 = 0;
      return stats;
    },
  };
}
