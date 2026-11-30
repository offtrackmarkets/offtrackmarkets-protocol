import { register, hrefOf, handleOf, caSlotModel } from './register.js';
import { initReveal, initProgress, initSpotlight, initHero } from './motion.js';
import { initBoard } from './board.js';

const $ = (s) => document.querySelector(s);

/* ---------- CA slot ---------- */
function initCA() {
  const slot = $('#ca');
  const text = $('#caText');
  const live = $('#caLive');
  const model = caSlotModel(register.ca);
  text.textContent = model.text;
  slot.dataset.mode = model.mode;
  if (!model.copyable) {
    slot.disabled = true;
    slot.setAttribute('aria-disabled', 'true');
    $('#caHint').textContent = 'Soon';
    return;
  }
  slot.disabled = false;
  slot.removeAttribute('aria-disabled');
  slot.setAttribute('aria-label', 'Copy contract address');
  $('#caHint').textContent = 'Copy';
  let t = 0;
  slot.addEventListener('click', async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(register.ca.value); ok = true; }
    catch {
      const ta = Object.assign(document.createElement('textarea'), { value: register.ca.value });
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    clearTimeout(t);
    slot.classList.toggle('is-copied', ok);
    $('#caHint').textContent = ok ? 'Copied' : 'Copy failed';
    live.textContent = ok ? 'Contract address copied' : 'Copy failed';
    t = setTimeout(() => { slot.classList.remove('is-copied'); $('#caHint').textContent = 'Copy'; live.textContent = ''; }, 1600);
  });
}

/* ---------- Social + links (link rule: href only when stated) ---------- */
function initLinks() {
  const x = $('#socialX');
  const xh = hrefOf(register.x);
  if (xh) { x.href = xh; x.target = '_blank'; x.rel = 'noopener noreferrer'; x.setAttribute('aria-label', `X ${handleOf(register.x)}`); }
  else { x.removeAttribute('href'); x.setAttribute('aria-disabled', 'true'); }
  const g = $('#socialGh');
  const gh = hrefOf(register.github);
  if (gh) { g.href = gh; g.target = '_blank'; g.rel = 'noopener noreferrer'; g.setAttribute('aria-label', `GitHub ${handleOf(register.github)}`); }
  else { g.removeAttribute('href'); g.setAttribute('aria-disabled', 'true'); g.setAttribute('aria-label', 'GitHub not announced yet'); g.setAttribute('role', 'img'); }
  const ex = $('#explorerLink');
  const eh = hrefOf(register.chain.explorer);
  if (eh) { ex.href = eh; ex.target = '_blank'; ex.rel = 'noopener noreferrer'; ex.textContent = register.chain.explorer.url.replace(/^https?:\/\//, ''); }
  else { ex.removeAttribute('href'); ex.textContent = DASHES; }
}
const DASHES = '· · ·';

/* ---------- Chain facts + wallet ---------- */
function initChain() {
  const c = register.chain;
  $('#chainName').textContent = c.name;
  $('#chainId').textContent = `${c.chainId} · ${c.chainIdHex}`;
  $('#chainCur').textContent = c.currency;
  $('#chainRpc').textContent = c.rpc;
  document.querySelectorAll('[data-chain="name"]').forEach((e) => (e.textContent = c.name));
  document.querySelectorAll('[data-chain="id"]').forEach((e) => (e.textContent = String(c.chainId)));
  document.querySelectorAll('[data-chain="cur"]').forEach((e) => (e.textContent = c.currency));
  const btn = $('#addChain');
  const msg = $('#chainMsg');
  btn.addEventListener('click', async () => {
    if (!window.ethereum?.request) { msg.textContent = 'No wallet detected in this browser.'; return; }
    try {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: c.chainIdHex,
          chainName: c.name,
          nativeCurrency: { name: c.currency, symbol: c.currency, decimals: 18 },
          rpcUrls: [c.rpc],
          blockExplorerUrls: c.explorer.state === 'stated' ? [c.explorer.url] : [],
        }],
      });
      msg.textContent = 'Network request sent to your wallet.';
    } catch { msg.textContent = 'Wallet declined the request.'; }
  });
}

document.documentElement.classList.add('js');
initCA();
initLinks();
initChain();
initHero();
initProgress();
initSpotlight();
initBoard();
initReveal();
