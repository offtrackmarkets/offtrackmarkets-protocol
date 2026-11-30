export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Damped spring solver (semi-implicit Euler, fixed 1/240s sub-step). */
export function spring(from, to, onUpdate, { k = 170, c = 22, m = 1, onDone } = {}) {
  let x = from, v = 0, last = performance.now(), raf = 0, acc = 0;
  const dt = 1 / 240;
  const frame = (now) => {
    acc += Math.min(0.05, (now - last) / 1000);
    last = now;
    while (acc >= dt) {
      v += ((-k * (x - to) - c * v) / m) * dt;
      x += v * dt;
      acc -= dt;
    }
    if (Math.abs(x - to) < 0.0008 && Math.abs(v) < 0.0008) {
      onUpdate(to);
      onDone?.();
      return;
    }
    onUpdate(x);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

/** Scroll-reveal with spring physics and per-group stagger. */
export function initReveal() {
  const els = [...document.querySelectorAll('[data-reveal]')];
  if (reduced() || !('IntersectionObserver' in window)) {
    els.forEach((e) => { e.style.opacity = '1'; e.style.transform = 'none'; });
    return;
  }
  const groups = new Map();
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      io.unobserve(en.target);
      const el = en.target;
      const i = Number(el.dataset.i || 0);
      setTimeout(() => {
        spring(0, 1, (p) => {
          el.style.opacity = String(Math.min(1, Math.max(0, p)));
          el.style.transform = `translate3d(0,${(1 - p) * 28}px,0) scale(${0.985 + 0.015 * p})`;
        }, { onDone: () => { el.style.transform = 'none'; } });
      }, i * 70);
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  for (const el of els) {
    const g = el.dataset.group;
    if (g) { const n = groups.get(g) ?? 0; el.dataset.i = String(n); groups.set(g, n + 1); }
    io.observe(el);
  }
}

export function initProgress() {
  const bar = document.getElementById('progress');
  if (!bar) return;
  let queued = false;
  const upd = () => {
    queued = false;
    const h = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})`;
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(upd); } }, { passive: true });
  addEventListener('resize', upd);
  upd();
}

/** Spotlight: pointer position drives --mx/--my on [data-spot]. */
export function initSpotlight() {
  if (!matchMedia('(hover: hover)').matches) return;
  document.addEventListener('pointermove', (e) => {
    const t = e.target.closest?.('[data-spot]');
    if (!t) return;
    const r = t.getBoundingClientRect();
    t.style.setProperty('--mx', e.clientX - r.left + 'px');
    t.style.setProperty('--my', e.clientY - r.top + 'px');
  }, { passive: true });
}

/** Count a number text from its previous value to a new one. */
export function countTo(el, to, fmt, { duration = 700 } = {}) {
  const from = el.dataset.v === undefined ? 0 : Number(el.dataset.v); // first paint counts up from zero
  el.dataset.v = String(to);
  if (el._stop) el._stop();
  if (reduced() || !Number.isFinite(from) || to == null || from === to) {
    el.textContent = fmt(to);
    return;
  }
  el.textContent = fmt(from);
  const t0 = performance.now();
  let raf = 0;
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (p < 1) raf = requestAnimationFrame(tick); else el.textContent = fmt(to);
  };
  raf = requestAnimationFrame(tick);
  el._stop = () => cancelAnimationFrame(raf);
}

export function flash(el, up) {
  if (reduced()) return;
  const cls = up ? 'flash-up' : 'flash-down';
  el.classList.remove('flash-up', 'flash-down');
  void el.offsetWidth;
  el.classList.add(cls);
}

/** Hero: stars, pointer + scroll parallax over [data-depth] layers. */
export function initHero() {
  const hero = document.getElementById('hero');
  if (!hero) return;
  const stars = hero.querySelector('.stars');
  if (stars) {
    const n = innerWidth < 640 ? 40 : 90;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i');
      s.style.left = Math.random() * 100 + '%';
      s.style.top = Math.random() * 100 + '%';
      const z = Math.random();
      s.style.width = s.style.height = (z > 0.9 ? 3 : z > 0.6 ? 2 : 1) + 'px';
      s.style.animationDelay = (Math.random() * 5).toFixed(2) + 's';
      s.style.animationDuration = (2.5 + Math.random() * 4).toFixed(2) + 's';
      frag.appendChild(s);
    }
    stars.appendChild(frag);
  }
  if (reduced()) return;
  const layers = [...hero.querySelectorAll('[data-depth]')];
  let tx = 0, ty = 0, cx = 0, cy = 0, sy = 0, raf = 0;
  const loop = () => {
    cx += (tx - cx) * 0.08;
    cy += (ty - cy) * 0.08;
    for (const l of layers) {
      const d = Number(l.dataset.depth);
      l.style.transform = `translate3d(${cx * d * 26}px,${cy * d * 18 + sy * d * -0.18}px,0)`;
    }
    raf = requestAnimationFrame(loop);
  };
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    tx = (e.clientX - r.left) / r.width - 0.5;
    ty = (e.clientY - r.top) / r.height - 0.5;
  }, { passive: true });
  hero.addEventListener('pointerleave', () => { tx = 0; ty = 0; });
  addEventListener('scroll', () => { sy = Math.min(scrollY, innerHeight); }, { passive: true });
  new IntersectionObserver(([en]) => {
    cancelAnimationFrame(raf);
    if (en.isIntersecting) raf = requestAnimationFrame(loop);
  }).observe(hero);
}
