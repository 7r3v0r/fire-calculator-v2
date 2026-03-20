/**
 * FireSound - Web Audio API sound effects. Off by default.
 * No audio files — all tones generated programmatically.
 */
(function() {
  var ctx = null;
  var enabled = false;
  var initialized = false;

  function init() {
    enabled = localStorage.getItem('fire-sound') === 'true';
    updateButton();
    var btn = document.getElementById('sound-toggle');
    if (btn) btn.addEventListener('click', toggle);
    document.addEventListener('click', ensureContext, { once: true });
    document.addEventListener('keydown', ensureContext, { once: true });
  }

  function ensureContext() {
    if (initialized) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      initialized = true;
    } catch (e) { /* unsupported */ }
  }

  function toggle() {
    enabled = !enabled;
    localStorage.setItem('fire-sound', enabled ? 'true' : 'false');
    updateButton();
    if (enabled) ensureContext();
  }

  function updateButton() {
    var btn = document.getElementById('sound-toggle');
    if (!btn) return;
    btn.querySelector('span').textContent = enabled ? '🔊' : '🔇';
    btn.title = enabled ? 'Sound on' : 'Sound off';
  }

  function tone(freq, dur, type, vol, startAt) {
    if (!ctx) return;
    var t = startAt || ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol || 0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  var sounds = {
    badge: function() {
      // 2-note ascending chime
      tone(523.25, 0.18, 'sine', 0.1);
      tone(659.25, 0.28, 'sine', 0.1, ctx.currentTime + 0.12);
    },
    milestone: function() {
      // 3-note major chord
      tone(392, 0.18, 'sine', 0.09);
      tone(493.88, 0.18, 'sine', 0.09, ctx.currentTime + 0.13);
      tone(587.33, 0.32, 'sine', 0.11, ctx.currentTime + 0.26);
    },
    levelUp: function() {
      // Ascending arpeggio
      var notes = [261.63, 329.63, 392, 523.25, 659.25];
      var t = ctx.currentTime;
      for (var i = 0; i < notes.length; i++) {
        var dur = i === notes.length - 1 ? 0.35 : 0.12;
        tone(notes[i], dur, i < 4 ? 'triangle' : 'sine', 0.09, t + i * 0.1);
      }
    },
    streak: function() {
      // Soft crackle via filtered noise
      if (!ctx) return;
      var dur = 0.5;
      var len = Math.floor(ctx.sampleRate * dur);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.15)) * 0.04;
      }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var g = ctx.createGain();
      g.gain.value = 0.08;
      var filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 2000;
      src.connect(filt);
      filt.connect(g);
      g.connect(ctx.destination);
      src.start();
    },
    fireReached: function() {
      // Celebration jingle
      var notes = [392, 440, 523.25, 587.33, 659.25, 783.99];
      var t = ctx.currentTime;
      for (var i = 0; i < notes.length; i++) {
        var dur = i === notes.length - 1 ? 0.5 : 0.15;
        tone(notes[i], dur, 'sine', i === notes.length - 1 ? 0.14 : 0.1, t + i * 0.12);
      }
    }
  };

  function play(eventName) {
    if (!enabled || !ctx) return;
    if (sounds[eventName]) sounds[eventName]();
  }

  window.FireSound = {
    init: init,
    play: play,
    toggle: toggle
  };
})();
