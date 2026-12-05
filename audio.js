"use strict";

const GameAudio = (() => {
  const masterGain = 1.8;
  const lastBites = [-1, -1];
  const comboIntervals = [1, 1, 1.125, 1.25, 1.5, 1.5, 1.667, 1.875, 2];
  let enabled = true;
  try { enabled = localStorage.getItem("deep-blue-muted") !== "1"; } catch {}
  let context;
  let output;
  let noise;

  function unlock() {
    if (!enabled) return;
    if (!context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      context = new Audio();
      output = context.createGain();
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -15;
      compressor.knee.value = 12;
      compressor.ratio.value = 8;
      compressor.attack.value = .003;
      compressor.release.value = .12;
      output.gain.value = masterGain;
      const headroom = context.createGain();
      headroom.gain.value = .8;
      output.connect(compressor).connect(headroom).connect(context.destination);
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
    }
    if (context.state === "suspended") context.resume().catch(() => {});
  }

  function setEnabled(value) {
    enabled = value;
    try { localStorage.setItem("deep-blue-muted", value ? "0" : "1"); } catch {}
    if (value) unlock();
    if (output) output.gain.setTargetAtTime(value ? masterGain : 0, context.currentTime, .022);
  }

  function envelope(target, time, duration, volume, attack) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, time + duration);
    gain.connect(target);
    return gain;
  }

  function note(target, time, duration, first, last, volume, wave = "sine") {
    const osc = context.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(first, time);
    osc.frequency.exponentialRampToValueAtTime(last, time + duration);
    osc.connect(envelope(target, time, duration, volume, Math.min(.016, duration / 4)));
    osc.start(time);
    osc.stop(time + duration);
  }

  function water(target, time, duration, first, last, volume) {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = .8;
    filter.frequency.setValueAtTime(first, time);
    filter.frequency.exponentialRampToValueAtTime(last, time + duration);
    source.connect(filter).connect(envelope(target, time, duration, volume, Math.min(.035, duration / 4)));
    source.start(time, Math.random() * .33);
    source.stop(time + duration);
  }

  function chime(target, time, pitch, volume, decay = .36) {
    note(target, time, decay, pitch, pitch * .997, volume);
    note(target, time, decay * .35, pitch * 2.68, pitch * 2.66, volume * .22);
  }

  function play(kind, pan = 0, detail = 0) {
    if (!enabled) return;
    unlock();
    if (!context) return;
    const time = context.currentTime + .008;
    const side = pan < 0 ? 0 : 1;
    if (kind === "eat" && time - lastBites[side] < .075) return;
    const target = context.createStereoPanner ? context.createStereoPanner() : context.createGain();
    if (target.pan) target.pan.value = pan * .65;
    target.connect(output);
    setTimeout(() => target.disconnect(), 1100);
    switch (kind) {
      case "eat": {
        lastBites[side] = time;
        const interval = comboIntervals[Math.max(0, Math.min(8, Math.round(detail)))] || 1;
        const pitch = 235 * interval * (.96 + Math.random() * .08);
        note(target, time, .09, pitch, pitch * .45, .18);
        note(target, time + .035, .08, pitch * 1.1, pitch * 2.1, .065);
        water(target, time, .075, 1250, 430, .14);
        if (detail >= 3 && (detail === 3 || detail === 6 || detail === 8)) {
          chime(target, time + .08, 440 * interval, .046, .22);
        }
        break;
      }
      case "dash":
        water(target, time, .12, 340, 2600, .35);
        water(target, time + .076, .24, 2100, 330, .3);
        note(target, time + .012, .18, 145, 70, .11, "triangle");
        break;
      case "hurt":
        water(target, time, .16, 970, 146, .26);
        [0, .16].forEach((delay, index) => note(target, time + delay, .19, 182 - index * 32, 91 - index * 18, .22 - index * .055, "triangle"));
        break;
      case "shield":
        water(target, time, .11, 2700, 700, .17);
        chime(target, time, 741, .13, .23);
        chime(target, time + .082, 495, .10, .32);
        break;
      case "equip":
        water(target, time, .06, 2800, 640, .18);
        chime(target, time, 330, .14, .18);
        chime(target, time + .09, 660, .09);
        break;
      case "pickup":
        [523, 784].forEach((pitch, index) => chime(target, time + index * .065, pitch, .09));
        water(target, time, .13, 1740, 860, .06);
        break;
      case "grow":
        [294, 370, 440, 587].forEach((pitch, index) => chime(target, time + index * .075, pitch, .115, .52));
        break;
      case "event":
        [0, .29].forEach((delay, index) => chime(target, time + delay, 392, index ? .055 : .13, .45));
        water(target, time, .48, 240, 1150, .14);
        break;
      case "start":
      case "end": {
        const chord = kind === "end" ? [294, 220, 147] : [147, 220, 330];
        chord.forEach((pitch, index) => note(target, time + index * .07, .46, pitch, pitch * .99, .105));
        water(target, time, .4, 320, 720, .08);
        break;
      }
      default:
        note(target, time, .085, 390, 520, .085);
    }
  }

  return { play, unlock, setEnabled, get enabled() { return enabled; } };
})();
