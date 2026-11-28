// Tally winner celebration: the winner's name pulses in the middle of the screen while
// confetti falls, fireworks go off, and a crowd cheers and claps.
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
  }
  ['pointerdown', 'touchend', 'keydown'].forEach(ev => document.addEventListener(ev, unlock, { passive: true }));

  const rnd = (a, b) => a + Math.random() * (b - a);
  function noiseSrc(at, dur) { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(at, rnd(0, 1.5)); s.stop(at + dur); return s; }
  function env(at, peak, attack, hold, release) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.setValueAtTime(peak, at + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release); return g;
  }

  // A crowd roar: several bands of noise swelling together, plus voices sliding up ("whooo!").
  function cheer(at) {
    const len = 4.2;
    [[700, 1.2, .35], [1300, 1.6, .3], [2200, 2.2, .2], [3400, 3, .1]].forEach(([f, q, vol]) => {
      const s = noiseSrc(at, len + .2), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const g = env(at, vol, .5, 2.4, 1.3);
      // a slow wobble so it sounds like many people, not a hiss
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = rnd(3, 6); lg.gain.value = vol * .35;
      lfo.connect(lg); lg.connect(g.gain); lfo.start(at); lfo.stop(at + len);
      s.connect(bp); bp.connect(g); g.connect(master);
    });
    for (let i = 0; i < 9; i++) {
      const t = at + rnd(.1, 2.6), o = ctx.createOscillator(), f = ctx.createBiquadFilter(), base = rnd(260, 520);
      o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * rnd(1.5, 2.1), t + rnd(.35, .6));
      o.frequency.exponentialRampToValueAtTime(base * rnd(1.1, 1.4), t + rnd(.9, 1.3));
      f.type = 'bandpass'; f.frequency.value = rnd(900, 1500); f.Q.value = 2.5;
      const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = rnd(5, 7); vg.gain.value = base * .03; vib.connect(vg); vg.connect(o.frequency);
      const g = env(t, rnd(.025, .05), .08, rnd(.4, .8), .45);
      o.connect(f); f.connect(g); g.connect(master); o.start(t); vib.start(t); o.stop(t + 1.6); vib.stop(t + 1.6);
    }
  }
  // Clapping: lots of quick, slightly different claps from different "hands".
  function clapping(at, seconds) {
    const n = Math.round(seconds * 16);
    for (let i = 0; i < n; i++) {
      const t = at + rnd(0, seconds), s = noiseSrc(t, .12), bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = rnd(1000, 2400); bp.Q.value = rnd(.8, 1.6);
      const fade = Math.min(1, (at + seconds - t) / 1.2);
      const g = env(t, rnd(.12, .3) * fade + .01, .002, .004, rnd(.04, .08));
      s.connect(bp); bp.connect(g); g.connect(master);
    }
  }
  // A firework: a low boom, then crackles.
  function boom(at) {
    const s = noiseSrc(at, 1.2), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, at); lp.frequency.exponentialRampToValueAtTime(120, at + .8);
    const g = env(at, .7, .01, .03, .9); s.connect(lp); lp.connect(g); g.connect(master);
    for (let i = 0; i < 14; i++) {
      const t = at + rnd(.15, .9), c = noiseSrc(t, .05), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
      const cg = env(t, rnd(.05, .15), .001, .002, .03); c.connect(hp); hp.connect(cg); cg.connect(master);
    }
  }
  // A quick rising whistle before each burst.
  function whistle(at, dur) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(700, at); o.frequency.exponentialRampToValueAtTime(2200, at + dur);
    const g = env(at, .03, .05, dur - .1, .05); o.connect(g); g.connect(master); o.start(at); o.stop(at + dur + .1);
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
      if (sound && ctx) boom(ctx.currentTime + .02);
    };

    const sound = opt.sound !== false;
    if (sound) {
      unlock();
      if (ctx) { const t = ctx.currentTime + .05; cheer(t); clapping(t + .4, 4.5); }
    }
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
        if (t < 7000 && t > nextRocket) { launch(); nextRocket = t + rnd(450, 900); if (sound && ctx) whistle(ctx.currentTime, .55); }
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
  function stop() {
    alive = false; cancelAnimationFrame(raf);
    const old = document.getElementById('party'); if (old) old.remove();
  }
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  window.TallyParty = { celebrate, stop, unlock };
})();
