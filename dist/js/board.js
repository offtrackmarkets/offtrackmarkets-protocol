import { register, hrefOf } from './register.js';
import {
  parseTrending, topByVolume, selectPair, parseOwnPair, dedupeOwn, marketPlan, ownRowVariant, withBackoff,
} from './market-model.js';
import { fmtPrice, fmtCompact, fmtPct, dirClass, DASH } from './format.js';
import { countTo, flash } from './motion.js';

const SLOTS = 10; // row #1 own token + rows 2-10 trending
const BRAND_LOGO = 'brand/logo-sm.png';
const FIELDS = [
  ['priceUsd', fmtPrice],
  ['change24h', fmtPct],
  ['volume24h', fmtCompact],
  ['liquidityUsd', fmtCompact],
];

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function tile(row, own) {
  const letter = esc((row?.symbol ?? '?').trim().charAt(0).toUpperCase() || '?');
  const src = own ? BRAND_LOGO : row?.image;
  const t = document.createElement('span');
  t.className = 'tile' + (own ? ' tile-brand' : '');
  if (src) {
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.src = src;
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => { t.textContent = letter; img.remove(); t.classList.add('tile-letter'); });
    t.appendChild(img);
  } else {
    t.textContent = letter;
    t.classList.add('tile-letter');
  }
  return t;
}

function skeletonRow(i) {
  const li = document.createElement('li');
  li.className = 'row is-skeleton';
  li.dataset.slot = String(i);
  li.setAttribute('data-spot', '');
  li.innerHTML = `
    <span class="c-rank num">${i + 1}</span>
    <span class="c-asset"><span class="tile sk"></span><span class="who"><b class="sk sk-t"></b><i class="sk sk-s"></i></span></span>
    <span class="c-price"><b class="sk sk-n"></b></span>
    <span class="c-chg"><b class="sk sk-n"></b></span>
    <span class="c-vol"><b class="sk sk-n"></b></span>
    <span class="c-liq"><b class="sk sk-n"></b></span>`;
  return li;
}

function fillRow(li, row, { own = false, placeholder = false, i = 0 } = {}) {
  const first = li.classList.contains('is-skeleton') || li.dataset.key !== (row?.address ?? row?.symbol ?? 'ph');
  if (first) {
    const label = placeholder ? 'OFFTRACK' : row.symbol;
    const sub = placeholder ? 'Awaiting launch address' : row.name;
    li.className = 'row' + (own ? ' row-own' : '') + (placeholder ? ' row-placeholder' : '');
    li.dataset.key = row?.address ?? row?.symbol ?? 'ph';
    li.innerHTML = `
      <span class="c-rank num">${i + 1}</span>
      <span class="c-asset"><span class="who"><b>${esc(label)}</b><i>${esc(sub)}</i></span></span>
      <span class="c-price"><b class="num" data-f="priceUsd"></b></span>
      <span class="c-chg"><b class="num" data-f="change24h"></b></span>
      <span class="c-vol"><b class="num" data-f="volume24h"></b></span>
      <span class="c-liq"><b class="num" data-f="liquidityUsd"></b></span>`;
    $('.c-asset', li).prepend(tile(row, own));
    li.classList.add('fade-in');
    li.style.setProperty('--d', i * 45 + 'ms');
    li.setAttribute('data-spot', '');
  }
  for (const [key, fmt] of FIELDS) {
    const el = $(`[data-f="${key}"]`, li);
    if (!el) continue;
    if (placeholder) { el.textContent = '· · · · ·'; continue; }
    const v = row[key];
    const prev = el.dataset.v;
    if (v == null) { el.textContent = DASH; el.dataset.v = ''; }
    else {
      countTo(el, v, fmt);
      if (prev !== undefined && prev !== '' && Number(prev) !== v) flash(el, v > Number(prev));
    }
    if (key === 'change24h') {
      el.classList.remove('gain', 'loss');
      const c = dirClass(v);
      if (c) el.classList.add(c);
    }
  }
}

export function initBoard() {
  const list = $('#board');
  const track = $('#tickerTrack');
  const note = $('#boardNote');
  const pill = $('#statusPill');
  const pillText = $('#statusText');
  const plan = marketPlan(register);
  const ca = register.ca;

  for (let i = 0; i < SLOTS; i++) list.appendChild(skeletonRow(i));
  const lis = [...list.children];

  const state = { trending: null, own: null, ownFailed: false, marketFailed: false };

  // Row #1: placeholder with BRAND LOGO when CA absent; live own-token row when stated.
  if (ownRowVariant(ca) === 'placeholder') {
    fillRow(lis[0], null, { own: true, placeholder: true, i: 0 });
    lis[0].setAttribute('aria-disabled', 'true');
  }

  function setStatus(ok) {
    pill.classList.toggle('is-off', !ok);
    pillText.textContent = ok ? 'Market live' : 'Market offline';
  }

  function tickerItem(r) {
    return `<span class="tk"><span class="tk-sym">${esc(r.symbol)}</span><span class="tk-px num">${fmtPrice(r.priceUsd)}</span><span class="tk-ch num ${dirClass(r.change24h)}">${fmtPct(r.change24h)}</span></span>`;
  }

  function renderTicker() {
    const items = [];
    if (state.own) items.push(state.own);
    if (state.trending) items.push(...state.trending);
    if (!items.length) { track.innerHTML = ''; track.classList.add('is-empty'); return; }
    track.classList.remove('is-empty');
    const html = items.map(tickerItem).join('');
    const sig = items.map((r) => r.symbol + r.priceUsd).join('|');
    if (track.dataset.sig === sig) return;
    track.dataset.sig = sig;
    track.innerHTML = `<div class="tk-run">${html}</div><div class="tk-run" aria-hidden="true">${html}</div>`;
  }

  function render() {
    // Trending rows 2-10, own token deduped out.
    if (state.trending) {
      const rows = dedupeOwn(state.trending, ca).slice(0, SLOTS - 1);
      rows.forEach((r, k) => fillRow(lis[k + 1], r, { i: k + 1 }));
      for (let k = rows.length + 1; k < SLOTS; k++) lis[k].classList.add('is-hidden');
    } else if (state.marketFailed) {
      for (let k = 1; k < SLOTS; k++) {
        const li = lis[k];
        li.className = 'row row-dash';
        li.innerHTML = `<span class="c-rank num">${k + 1}</span><span class="c-asset"><span class="tile tile-letter">?</span><span class="who"><b>${DASH}</b><i>No data</i></span></span><span class="c-price"><b>${DASH}</b></span><span class="c-chg"><b>${DASH}</b></span><span class="c-vol"><b>${DASH}</b></span><span class="c-liq"><b>${DASH}</b></span>`;
      }
    }
    if (ca.state === 'stated') {
      if (state.own) fillRow(lis[0], state.own, { own: true, i: 0 });
      else if (state.ownFailed) {
        lis[0].className = 'row row-own row-dash';
        lis[0].innerHTML = `<span class="c-rank num">1</span><span class="c-asset"></span><span class="c-price"><b>${DASH}</b></span><span class="c-chg"><b>${DASH}</b></span><span class="c-vol"><b>${DASH}</b></span><span class="c-liq"><b>${DASH}</b></span>`;
        $('.c-asset', lis[0]).append(tile({ symbol: 'O' }, true), Object.assign(document.createElement('span'), { className: 'who', innerHTML: '<b>OFFTRACK</b><i>Source unreachable</i>' }));
      }
    }
    renderTicker();
    const msgs = [];
    if (state.marketFailed) msgs.push(state.trending ? 'Market source unreachable. Showing the last good data.' : 'Market source unreachable. Retrying with backoff.');
    if (ca.state === 'stated' && state.ownFailed) msgs.push('Own-token source unreachable.');
    note.textContent = msgs.join(' ');
    note.hidden = !msgs.length;
    setStatus(!state.marketFailed);
  }

  async function getJson(url, signal) {
    const res = await fetch(url, { signal, headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  let ctrl = null;
  async function cycle() {
    ctrl?.abort();
    ctrl = new AbortController();
    const { signal } = ctrl;
    const jobs = [];
    if (plan.url) {
      jobs.push(
        withBackoff((s) => getJson(plan.url, s), { signal })
          .then((j) => {
            const rows = topByVolume(parseTrending(j), 10);
            if (!rows.length) throw new Error('empty');
            state.trending = rows;
            state.marketFailed = false;
          })
          .catch((e) => { if (e.name !== 'AbortError') state.marketFailed = true; }),
      );
    }
    if (ca.state === 'stated' && register.ownTokenSource.state === 'stated') {
      jobs.push(
        withBackoff((s) => getJson(register.ownTokenSource.urlFor(ca.value), s), { signal })
          .then((pairs) => {
            const own = parseOwnPair(selectPair(pairs));
            if (!own) throw new Error('no pairs');
            state.own = own;
            state.ownFailed = false;
          })
          .catch((e) => { if (e.name !== 'AbortError') state.ownFailed = true; }),
      );
    }
    await Promise.all(jobs);
    if (!signal.aborted) render();
  }

  // Poll every 60s, pause while hidden, fetch immediately on visible.
  let timer = 0;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(async () => { await cycle(); if (!document.hidden) schedule(); }, plan.intervalMs); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { clearTimeout(timer); ctrl?.abort(); }
    else { cycle().then(schedule); }
  });
  cycle().then(() => { if (!document.hidden) schedule(); });
  setStatus(true);
}

export { hrefOf };
