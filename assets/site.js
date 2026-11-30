// Shared behaviour for every page: menu, scroll progress, reveals, count-ups, photo slots.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Mobile menu
  const btn = document.querySelector('.menu-btn');
  const menu = document.getElementById('menu');
  if (btn && menu) {
    const set = (open) => {
      menu.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };
    btn.addEventListener('click', () => set(!menu.classList.contains('open')));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  }

  // Scroll progress bar
  const bar = document.querySelector('.progress');
  if (bar) {
    let queued = false;
    const paint = () => {
      queued = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(paint); } }, { passive: true });
    paint();
  }

  // Count-up numbers
  const countUp = (el) => {
    const target = parseFloat(el.dataset.count);
    const decimals = (el.dataset.count.split('.')[1] || '').length;
    const suffix = el.dataset.suffix || '';
    if (reduce || !isFinite(target)) return;
    const final = el.textContent;
    const t0 = performance.now(), dur = 1100;
    let done = false;
    const finish = () => { done = true; el.textContent = final; };
    const step = (now) => {
      if (done) return;
      const p = Math.min(1, (now - t0) / dur);
      if (p >= 1) return finish();
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = (target * eased).toFixed(decimals) + suffix;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    // Guarantee the real value even if animation frames are throttled or the tab is hidden.
    setTimeout(finish, dur + 150);
    document.addEventListener('visibilitychange', finish, { once: true });
  };

  // Reveal on scroll, bars and count-ups when they enter the viewport
  const watched = document.querySelectorAll('.reveal, .bars, [data-count]');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('in');
        if (e.target.dataset.count) countUp(e.target);
        io.unobserve(e.target);
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    watched.forEach((el) => io.observe(el));
  } else {
    watched.forEach((el) => el.classList.add('in'));
  }

  // Email links: also copy the address, so the link is useful even where no mail app opens.
  let toast, toastTimer;
  const say = (msg) => {
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
  };
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="mailto:"]');
    if (!link) return;
    const address = link.getAttribute('href').slice(7).split('?')[0];
    const done = () => say('Email address copied: ' + address);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(address).then(done, () => say('Email me at ' + address));
    } else {
      say('Email me at ' + address);
    }
  });

  // Photo slots: a figure appears only if its image file exists in /images.
  document.querySelectorAll('img[data-src]').forEach((img) => {
    const fig = img.closest('figure');
    img.addEventListener('load', () => { fig.hidden = false; });
    img.addEventListener('error', () => {
      const group = fig.closest('[data-photos]');
      const about = fig.closest('[data-about]');
      fig.remove();
      if (group && !group.querySelector('figure')) group.remove();
      if (about) about.classList.add('solo');
    });
    img.src = img.dataset.src;
  });
})();
