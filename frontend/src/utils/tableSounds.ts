export function playStorytellerPingChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [659.25, 880]; // E5 -> A5 gentle brass chime
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.0001, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.4);
    });
    window.setTimeout(() => void ctx.close(), 700);
  } catch {
    // Ignore autoplay/WebAudio errors
  }
}

export function playRoomInviteBell(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Warm tabletop brass bell: two resonant rings with metallic overtones.
    const strikes = [0, 0.22];
    const partials = [
      { freq: 880, gain: 0.16, decay: 0.85 },   // A5 fundamental
      { freq: 1760, gain: 0.08, decay: 0.6 },   // A6 octave
      { freq: 2637, gain: 0.045, decay: 0.42 }, // E7 shimmer
    ];

    strikes.forEach((offset) => {
      partials.forEach((p) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.freq, now + offset);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.linearRampToValueAtTime(p.gain, now + offset + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + p.decay);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + p.decay + 0.05);
      });
    });

    window.setTimeout(() => void ctx.close(), 1400);
  } catch {
    // Ignore autoplay/WebAudio errors
  }
}

export function playVoteTickSound(voteCounted: boolean): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = voteCounted ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(voteCounted ? 660 : 420, now);
    osc.frequency.exponentialRampToValueAtTime(voteCounted ? 520 : 280, now + 0.08);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(voteCounted ? 0.12 : 0.055, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (voteCounted ? 0.14 : 0.07));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);

    window.setTimeout(() => void ctx.close(), 300);
  } catch {
    // Ignore autoplay/WebAudio errors
  }
}
