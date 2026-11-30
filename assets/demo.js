// Interactive EEG simulation for the project page.
// The signal is synthetic and the detector is a simple energy threshold.
// It illustrates the sensitivity / false alarm / delay trade-off; it is not the trained model.
(() => {
  const root = document.getElementById('eeg-demo');
  if (!root) return;
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const statusEl = root.querySelector('[data-status]');
  const thrEl = root.querySelector('#thr');
  const thrLabel = root.querySelector('[data-thr]');
  const playBtn = root.querySelector('[data-act=play]');
  const stat = (k) => root.querySelector(`[data-stat=${k}]`);

  const CH = 8, FS = 50, PX = 2;            // channels, samples per second, pixels per sample
  const C = { bg: '#15130f', trace: '#e9e2d3', dim: '#8f8778', accent: '#c94f17', paper: '#f6f1e8', line: '#3a352c' };
  const phase = Array.from({ length: CH }, (_, i) => i * 1.7 + 0.4);
  const rnd = () => Math.random() * 2 - 1;

  let W = 0, H = 0, N = 0;                    // css size, samples visible
  let buf = [], score = [], prev = [];
  let t = 0, playing = false, raf = 0, last = 0, carry = 0;
  let seizure = null, artifact = null, nextSeizure = FS * 6, nextArtifact = FS * 3;
  let ema = 0.4, above = 0, armed = true, alarmUntil = 0;
  let marks = [];                             // {t, kind: 'onset' | 'end' | 'hit' | 'false'}
  const s = { total: 0, caught: 0, missed: 0, falseAlarms: 0, delays: [] };

  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    N = Math.ceil((W - 44) / PX);
    buf = Array.from({ length: CH }, (_, c) => (buf[c] || []).slice(-N));
    score = score.slice(-N);
    draw();
  }

  function sample() {
    // schedule events
    if (!seizure && t >= nextSeizure) startSeizure();
    if (!artifact && t >= nextArtifact) startArtifact();
    let ll = 0;
    for (let c = 0; c < CH; c++) {
      let v = Math.sin(t * 0.21 + phase[c]) * 0.5 + rnd() * 0.6;
      if (artifact && c < 3) v += rnd() * 3.0;
      if (seizure) {
        const k = Math.min(1, (t - seizure.start) / (FS * 3));
        v += k * (Math.sin(t * 0.75 + phase[c]) * 3.2 + Math.sin(t * 0.37 + c) * 1.2);
      }
      ll += Math.abs(v - (prev[c] || 0));
      prev[c] = v;
      buf[c].push(v); if (buf[c].length > N) buf[c].shift();
    }
    ema += (ll / CH - ema) / FS;              // about one second of smoothing
    score.push(ema); if (score.length > N) score.shift();
    detect();
    if (artifact && t >= artifact.end) { artifact = null; nextArtifact = t + FS * (7 + Math.random() * 8); }
    if (seizure && t >= seizure.end) endSeizure();
    t++;
  }

  function detect() {
    const thr = +thrEl.value;
    if (ema > thr) above++; else above = 0;
    if (ema < thr * 0.8) armed = true;
    if (armed && above >= FS * 0.5) {
      armed = false;
      alarmUntil = t + FS * 1.2;
      if (seizure && !seizure.detected) {
        seizure.detected = true; s.caught++;
        s.delays.push((t - seizure.start) / FS);
        marks.push({ t, kind: 'hit' });
      } else if (!seizure) {
        s.falseAlarms++; marks.push({ t, kind: 'false' });
      }
      renderStats();
    }
  }

  function startSeizure() {
    if (seizure) return;
    seizure = { start: t, end: t + FS * 8, detected: false };
    s.total++; marks.push({ t, kind: 'onset' }); renderStats();
  }
  function endSeizure() {
    if (!seizure.detected) s.missed++;
    marks.push({ t, kind: 'end' });
    seizure = null; nextSeizure = t + FS * (16 + Math.random() * 10); renderStats();
  }
  function startArtifact() { artifact = { end: t + FS * (0.7 + Math.random() * 0.6) }; }

  function renderStats() {
    stat('caught').textContent = `${s.caught} / ${s.total}`;
    stat('missed').textContent = s.missed;
    stat('false').textContent = s.falseAlarms;
    stat('delay').textContent = s.delays.length ? (s.delays.reduce((a, b) => a + b, 0) / s.delays.length).toFixed(1) + ' s' : '-';
  }

  const xOf = (ti) => W - (t - ti) * PX;

  function draw() {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const scoreH = 64, top = 18, rows = H - scoreH - top - 8, gap = rows / CH, x0 = 44;

    // seizure shading
    let open = null;
    const spans = [];
    for (const m of marks) {
      if (m.kind === 'onset') open = m.t;
      if (m.kind === 'end' && open !== null) { spans.push([open, m.t]); open = null; }
    }
    if (open !== null) spans.push([open, t]);
    ctx.fillStyle = 'rgba(201,79,23,.16)';
    for (const [a, b] of spans) {
      const xa = Math.max(x0, xOf(a)), xb = Math.min(W, xOf(b));
      if (xb > x0) ctx.fillRect(xa, top - 6, xb - xa, rows + 6);
    }

    // traces
    ctx.lineWidth = 1.1; ctx.lineJoin = 'round'; ctx.strokeStyle = C.trace;
    ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace'; ctx.textBaseline = 'middle';
    for (let c = 0; c < CH; c++) {
      const y = top + gap * (c + 0.5), d = buf[c], n = d.length;
      ctx.fillStyle = C.dim; ctx.fillText('CH' + (c + 1), 8, y);
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = W - (n - i) * PX;
        if (x < x0) continue;
        const yy = y + Math.max(-gap * 0.6, Math.min(gap * 0.6, d[i] * gap * 0.11));
        if (i === 0 || W - (n - i + 1) * PX < x0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }

    // event markers
    for (const m of marks) {
      const x = xOf(m.t); if (x < x0 || m.kind === 'end') continue;
      ctx.beginPath(); ctx.moveTo(x, top - 6); ctx.lineTo(x, top + rows);
      if (m.kind === 'onset') { ctx.setLineDash([]); ctx.strokeStyle = C.accent; ctx.lineWidth = 1.5; }
      else { ctx.setLineDash([4, 4]); ctx.strokeStyle = m.kind === 'hit' ? C.paper : '#e7b23c'; ctx.lineWidth = 1.5; }
      ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = m.kind === 'onset' ? C.accent : (m.kind === 'hit' ? C.paper : '#e7b23c');
      const label = m.kind === 'onset' ? 'SEIZURE' : (m.kind === 'hit' ? 'ALARM' : 'FALSE ALARM');
      ctx.textAlign = x > W - 90 ? 'right' : 'left';
      ctx.fillText(label, x + (ctx.textAlign === 'left' ? 5 : -5), top + (m.kind === 'onset' ? 0 : 12));
      ctx.textAlign = 'left';
    }

    // detector score and threshold
    const sy = H - scoreH, thr = +thrEl.value, max = 2.4;
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(W, sy); ctx.stroke();
    ctx.fillStyle = C.dim; ctx.fillText('SCORE', 8, sy + 14);
    const yv = (v) => H - 6 - Math.min(1, v / max) * (scoreH - 14);
    ctx.setLineDash([5, 4]); ctx.strokeStyle = C.accent; ctx.beginPath(); ctx.moveTo(x0, yv(thr)); ctx.lineTo(W, yv(thr)); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = C.paper; ctx.lineWidth = 1.4; ctx.beginPath();
    for (let i = 0, n = score.length; i < n; i++) {
      const x = W - (n - i) * PX; if (x < x0) continue;
      if (x - PX < x0 || i === 0) ctx.moveTo(x, yv(score[i])); else ctx.lineTo(x, yv(score[i]));
    }
    ctx.stroke();
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    carry += dt * FS;
    while (carry >= 1) { sample(); carry--; }
    marks = marks.filter((m) => xOf(m.t) > -400);
    root.classList.toggle('alarm', t < alarmUntil);
    statusEl.textContent = t < alarmUntil ? 'Alarm' : (seizure ? 'Seizure in progress' : 'Monitoring');
    draw();
    if (playing) raf = requestAnimationFrame(frame);
  }

  function setPlaying(on) {
    playing = on;
    root.classList.toggle('playing', on);
    playBtn.textContent = on ? 'Pause' : 'Play';
    if (on) { last = performance.now(); raf = requestAnimationFrame(frame); }
    else { cancelAnimationFrame(raf); root.classList.remove('alarm'); statusEl.textContent = 'Paused'; }
  }

  function thrText() {
    const v = +thrEl.value;
    thrLabel.textContent = v < 0.9 ? 'Very sensitive' : v < 1.35 ? 'Balanced' : v < 1.8 ? 'Strict' : 'Too strict';
    if (!playing) draw();
  }

  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'play') return setPlaying(!playing);
    if (!playing) setPlaying(true);
    if (act === 'seizure') startSeizure();
    if (act === 'bump') startArtifact();
  });
  thrEl.addEventListener('input', thrText);
  addEventListener('resize', resize);

  // pre-fill the screen so it is never an empty box, then wait for Play or for it to scroll into view
  resize();
  nextSeizure = Infinity; nextArtifact = Infinity;
  for (let i = 0; i < N; i++) sample();
  nextSeizure = t + FS * 5; nextArtifact = t + FS * 2.5;
  thrText(); renderStats(); draw();

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let userPaused = false;
  playBtn.addEventListener('click', () => { userPaused = !playing; });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !playing && !userPaused && !reduce) setPlaying(true);
      if (!e.isIntersecting && playing) { setPlaying(false); }
    }, { threshold: 0.35 }).observe(root);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) setPlaying(false); });
})();
