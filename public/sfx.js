// Petits sons 8 bits, générés avec l'API Web Audio. Coupés par défaut si l'utilisateur le demande.
(function () {
  let ctx = null;
  let muted = false;
  try {
    muted = localStorage.getItem("fq-mute") === "1";
  } catch {}

  function ensure() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function tone(freq, start, dur, type, vol) {
    const c = ensure();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || "square";
    o.frequency.value = freq;
    const t = c.currentTime + start;
    g.gain.setValueAtTime(vol || 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  const seq = (notes, step, type, vol) => notes.forEach((f, i) => f && tone(f, i * step, step * 1.4, type, vol));

  window.Sfx = {
    get muted() {
      return muted;
    },
    toggle() {
      muted = !muted;
      try {
        localStorage.setItem("fq-mute", muted ? "1" : "0");
      } catch {}
      if (!muted) this.select();
      return muted;
    },
    tick: () => tone(880, 0, 0.02, "square", 0.012),
    select: () => seq([523, 784], 0.06),
    start: () => seq([392, 523, 659, 784, 1047], 0.08),
    send: () => seq([330, 440, 554], 0.07, "triangle", 0.08),
    pip: (i) => tone(440 + i * 110, 0, 0.09, "square", 0.04),
    good: () => seq([523, 659, 784, 1047, 784, 1047], 0.09),
    ok: () => seq([440, 554, 659], 0.1),
    bad: () => seq([220, 196, 165], 0.16, "sawtooth", 0.04),
    coin: () => seq([988, 1319], 0.07),
    win: () => seq([523, 523, 523, 659, 784, 659, 784, 1047], 0.1),
  };
})();
