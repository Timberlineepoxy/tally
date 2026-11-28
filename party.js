// Tally winner celebration: the winner's name pulses in the middle of the screen while
// confetti falls, fireworks go off, a victory fanfare plays and everyone claps.
// Every sound is made on the fly with the Web Audio API, so it works offline with no files.
(function () {
  'use strict';
  let ctx = null, master = null, noise = null;

  // Phones only allow sound after a tap, so wake the audio up on the first touch.
  function unlock() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        ctx = new AC();
        const comp = ctx.createDynamicsCompressor();
        master = ctx.createGain(); master.gain.value = 0.9;
        master.connect(comp); comp.connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { ctx = null; }
    // iPhones also only let a page talk after a tap: say nothing once to wake the voice up.
    try {
      if (!voiceReady && window.speechSynthesis) {
        voiceReady = true;
        const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u);
      }
    } catch (e) {}
  }
  let voiceReady = false;

  // The announcer: the phone's built-in voice says "Vinny wins!", pitched up and excited.
  function allVoices() { return (window.speechSynthesis && speechSynthesis.getVoices()) || []; }
  function pickVoice(name) {
    const vs = allVoices();
    if (name) { const v = vs.find(x => x.name === name); if (v) return v; }
    const en = vs.filter(v => /^en[-_]/i.test(v.lang));
    const fav = ['Aaron', 'Fred', 'Samantha', 'Google US English', 'Microsoft Guy', 'Microsoft Mark', 'Microsoft Zira', 'Alex'];
    for (const n of fav) { const v = en.find(x => x.name.indexOf(n) === 0); if (v) return v; }
    return en.find(v => /en[-_]US/i.test(v.lang)) || en[0] || null;
  }
  // vo: { name: voice to use ('' = automatic), rate: speed x1, pitch: pitch x1 }
  function announce(names, vo) {
    if (!window.speechSynthesis) return;
    vo = vo || {};
    const rm = +vo.rate || 1, pm = +vo.pitch || 1;
    try {
      speechSynthesis.cancel();
      const who = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
      const v = pickVoice(vo.name);
      const say = (text, rate, pitch) => {
        const u = new SpeechSynthesisUtterance(text);
        if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
        u.volume = 1; u.rate = Math.min(2, Math.max(.3, rate * rm)); u.pitch = Math.min(2, Math.max(0, pitch * pm)); speechSynthesis.speak(u);
      };
      // Game-show style: a slow, deep build-up, a beat of silence, then the name.
      say(names.length > 1 ? 'And the winners are...' : 'And the winner is...', 0.85, 0.8);
      say(who + '!', 0.8, 1.0);
    } catch (e) {}
  }
  let onVoices = null;
  if (window.speechSynthesis) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => { if (onVoices) onVoices(); }; }
  ['pointerdown', 'touchend', 'keydown'].forEach(ev => document.addEventListener(ev, unlock, { passive: true }));

  const rnd = (a, b) => a + Math.random() * (b - a);
  function noiseSrc(at, dur) { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(at, rnd(0, 1.5)); s.stop(at + dur); return s; }
  function env(at, peak, attack, hold, release) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.setValueAtTime(peak, at + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release); return g;
  }

  // A trumpet-style victory fanfare: "ta-da-da-DAAAA!" ending on a big major chord.
  function brass(freq, t, dur, vol, vibrato) {
    const out = env(t, vol, .03, Math.max(.01, dur - .2), .25);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(500, t); lp.frequency.exponentialRampToValueAtTime(freq * 5, t + .06); lp.frequency.exponentialRampToValueAtTime(freq * 2.8, t + .3);
    [-5, 5].forEach(cents => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = cents;
      if (vibrato) { const v = ctx.createOscillator(), vg = ctx.createGain(); v.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(freq * .012, t + .5); v.connect(vg); vg.connect(o.frequency); v.start(t); v.stop(t + dur + .3); }
      o.connect(lp); o.start(t); o.stop(t + dur + .3);
    });
    lp.connect(out); out.connect(master);
  }
  function fanfare(at) {
    const G4 = 392, C5 = 523.25, E5 = 659.25, G5 = 783.99, C4 = 261.63;
    brass(G4, at, .13, .09); brass(C5, at + .15, .13, .09); brass(E5, at + .30, .13, .09); brass(G5, at + .45, .24, .1);
    [C4, C5, E5, G5].forEach(f => brass(f, at + .75, 1.6, f === C4 ? .07 : .06, true));
  }
  // Applause: a soft bed of "rain" plus lots of individual claps from different hands.
  function applause(at, seconds) {
    const bed = noiseSrc(at, seconds + .5), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = .5; lp.type = 'lowpass'; lp.frequency.value = 5000;
    const bg = env(at, .07, .4, seconds - 1.6, 1.4); bed.connect(bp); bp.connect(lp); lp.connect(bg); bg.connect(master);
    const n = Math.round(seconds * 26);
    for (let i = 0; i < n; i++) {
      const t = at + rnd(0, seconds), s = noiseSrc(t, .1), f = ctx.createBiquadFilter(), soft = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = rnd(900, 2000); f.Q.value = rnd(.8, 1.3); soft.type = 'lowpass'; soft.frequency.value = 4500;
      const fade = Math.min(1, (at + seconds - t) / 1.4, (t - at) / .4 + .3);
      const g = env(t, rnd(.05, .13) * fade + .005, .002, .003, rnd(.05, .09));
      s.connect(f); f.connect(soft); soft.connect(g); g.connect(master);
    }
  }
  // A soft, distant firework thump.
  function boom(at) {
    const s = noiseSrc(at, 1), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(320, at); lp.frequency.exponentialRampToValueAtTime(70, at + .7);
    const g = env(at, rnd(.22, .32), .015, .02, .8); s.connect(lp); lp.connect(g); g.connect(master);
  }

  // ───── visuals ─────
  let raf = 0, alive = false;
  function celebrate(opt) {
    // opt: { names: [..], colors: [..], line: 'Uno · 520 points', sound: true, onDone }
    stop();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const el = document.createElement('div'); el.id = 'party';
    const who = opt.names.length > 1 ? opt.names.slice(0, -1).join(', ') + ' & ' + opt.names[opt.names.length - 1] : opt.names[0];
    const glow = opt.colors[0] || '#ffd34d';
    el.innerHTML = `<canvas></canvas><div class="pwrap" style="--glow:${glow}">
        <div class="ptrophy" aria-hidden="true">🏆</div>
        <div class="pname">${esc(who)}</div>
        <div class="pwins">${opt.names.length > 1 ? 'WIN!' : 'WINS!'}</div>
        <div class="pline">${esc(opt.line || '')}</div>
      </div><div class="ptap">Tap anywhere to continue</div>`;
    document.body.appendChild(el);
    const name = el.querySelector('.pname');
    // shrink very long names so they fit across the screen
    const len = who.length; name.style.fontSize = len > 14 ? 'clamp(34px,11vw,72px)' : len > 8 ? 'clamp(44px,15vw,96px)' : 'clamp(56px,21vw,132px)';

    const cv = el.querySelector('canvas'), cx = cv.getContext('2d');
    let W = 0, H = 0; const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; cx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); addEventListener('resize', size);

    const palette = opt.colors.concat(['#ffd34d', '#ff5d8f', '#4fd1ff', '#7cf29c', '#ffffff', '#ff9f1c', '#b388ff']);
    const pick = () => palette[(Math.random() * palette.length) | 0];
    const confetti = [], sparks = [], rockets = [];
    const addConfetti = n => { for (let i = 0; i < n; i++) confetti.push({ x: rnd(0, W), y: rnd(-H * .6, -10), w: rnd(6, 11), h: rnd(9, 16), vx: rnd(-.6, .6), vy: rnd(1.6, 3.4), r: rnd(0, 6.3), vr: rnd(-.15, .15), sway: rnd(0, 6.3), c: pick(), round: Math.random() < .25 }); };
    const launch = () => rockets.push({ x: rnd(W * .15, W * .85), y: H + 10, vy: -rnd(9, 12.5) * (H / 800 + .25), c: pick(), ty: rnd(H * .12, H * .42) });
    const burst = (x, y, c) => {
      const n = 70, c2 = pick();
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + rnd(-.05, .05), sp = rnd(2, 6.5); sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, decay: rnd(.011, .02), c: Math.random() < .7 ? c : c2 }); }
      if (sound && ctx && Math.random() < .65) boom(ctx.currentTime + .02);
    };

    const sound = opt.sound !== false;
    if (sound) {
      unlock();
      if (ctx) { const t = ctx.currentTime + .05; fanfare(t); applause(t + 1, 4.5); }
    }
    // The announcer comes in on the big final chord of the fanfare.
    if (opt.voice !== false) voiceTimer = setTimeout(() => announce(opt.names, opt.voiceOpts), sound && ctx ? 800 : 300);
    if (navigator.vibrate) navigator.vibrate([60, 40, 60, 40, 120]);

    alive = true;
    const start = performance.now();
    let nextRocket = 0, confettiLeft = 4;
    if (!reduce) addConfetti(140);
    const frame = now => {
      if (!alive) return;
      const t = now - start;
      cx.clearRect(0, 0, W, H);
      if (!reduce) {
        // keep confetti coming for a few seconds, fireworks for about 7
        if (t > confettiLeft * 900 - 2700 && confettiLeft > 0 && t < 4000) { addConfetti(40); confettiLeft--; }
        if (t < 7000 && t > nextRocket) { launch(); nextRocket = t + rnd(450, 900); }
        for (let i = rockets.length - 1; i >= 0; i--) {
          const k = rockets[i]; k.y += k.vy; k.vy *= .985;
          cx.fillStyle = '#fff6d6'; cx.beginPath(); cx.arc(k.x, k.y, 2.4, 0, 7); cx.fill();
          cx.fillStyle = 'rgba(255,220,150,.35)'; cx.fillRect(k.x - 1, k.y, 2, 14);
          if (k.y <= k.ty || k.vy > -1.5) { burst(k.x, k.y, k.c); rockets.splice(i, 1); }
        }
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i]; s.x += s.vx; s.y += s.vy; s.vx *= .97; s.vy = s.vy * .97 + .06; s.life -= s.decay;
          if (s.life <= 0) { sparks.splice(i, 1); continue; }
          cx.globalAlpha = Math.max(0, s.life); cx.fillStyle = s.c; cx.beginPath(); cx.arc(s.x, s.y, 2.2, 0, 7); cx.fill();
        }
        cx.globalAlpha = 1;
        for (let i = confetti.length - 1; i >= 0; i--) {
          const p = confetti[i]; p.sway += .05; p.x += p.vx + Math.sin(p.sway) * .9; p.y += p.vy; p.r += p.vr;
          if (p.y > H + 20) { confetti.splice(i, 1); continue; }
          cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.fillStyle = p.c;
          if (p.round) { cx.beginPath(); cx.arc(0, 0, p.w / 2, 0, 7); cx.fill(); }
          else cx.fillRect(-p.w / 2, -p.h / 2 * Math.abs(Math.cos(p.sway)), p.w, p.h * Math.abs(Math.cos(p.sway)) + 1);
          cx.restore();
        }
      }
      if (t < 12000 || confetti.length || sparks.length) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    // Ignore taps for a moment so the tap that ended the game doesn't close it.
    let canClose = false; setTimeout(() => { canClose = true; el.classList.add('ready'); }, 1200);
    el.addEventListener('click', () => {
      if (!canClose) return;
      stop(); removeEventListener('resize', size);
      if (opt.onDone) opt.onDone();
    });
  }
  let voiceTimer = 0;
  function stop() {
    alive = false; cancelAnimationFrame(raf);
    clearTimeout(voiceTimer); try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {}
    const old = document.getElementById('party'); if (old) old.remove();
  }
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  window.TallyParty = { celebrate, stop, unlock, announce, voices: allVoices, chosenVoice: n => { const v = pickVoice(n); return v ? v.name : ''; },
    onVoices: f => { onVoices = f; }, hush: () => { try { speechSynthesis.cancel(); } catch (e) {} } };
})();
