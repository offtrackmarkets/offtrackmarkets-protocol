// Pure market logic (no DOM) so every branch can be proven in node.

const num = (v) => {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return Number.isFinite(n) ? n : null;
};

/** GeckoTerminal trending_pools -> unique tokens, volume desc. One entry per base token. */
export function parseTrending(json) {
  const included = new Map();
  for (const inc of json?.included ?? []) {
    if (inc?.type === 'token' && inc.attributes?.address) included.set(inc.attributes.address.toLowerCase(), inc.attributes);
  }
  const best = new Map();
  for (const p of json?.data ?? []) {
    const a = p?.attributes;
    if (!a) continue;
    const tokenId = p.relationships?.base_token?.data?.id ?? '';
    const addr = (tokenId.split('_')[1] ?? '').toLowerCase();
    const tok = included.get(addr) ?? {};
    const fallbackSym = (a.name ?? '').split('/')[0].trim();
    const row = {
      address: addr || null,
      symbol: tok.symbol || fallbackSym || '—',
      name: tok.name || fallbackSym || '—',
      image: tok.image_url && !/missing/i.test(tok.image_url) ? tok.image_url : null,
      priceUsd: num(a.base_token_price_usd),
      change24h: num(a.price_change_percentage?.h24),
      volume24h: num(a.volume_usd?.h24),
      liquidityUsd: num(a.reserve_in_usd),
    };
    const key = addr || row.symbol;
    const prev = best.get(key);
    if (!prev || (row.volume24h ?? 0) > (prev.volume24h ?? 0)) best.set(key, row);
  }
  return [...best.values()].sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0));
}

export const topByVolume = (rows, n = 10) => rows.slice(0, n);

/** DexScreener token-pairs: sort by volume.h24 desc, take pairs[0]. */
export function selectPair(pairs) {
  if (!Array.isArray(pairs) || !pairs.length) return null;
  return [...pairs].sort((a, b) => (num(b?.volume?.h24) ?? 0) - (num(a?.volume?.h24) ?? 0))[0];
}

export function parseOwnPair(pair) {
  if (!pair) return null;
  return {
    address: (pair.baseToken?.address ?? '').toLowerCase() || null,
    symbol: pair.baseToken?.symbol || '—',
    name: pair.baseToken?.name || '—',
    image: pair.info?.imageUrl || null,
    priceUsd: num(pair.priceUsd),
    change24h: num(pair.priceChange?.h24),
    volume24h: num(pair.volume?.h24),
    liquidityUsd: num(pair.liquidity?.usd),
  };
}

/** Remove the own token from the trending list (dedup). */
export const dedupeOwn = (rows, ca) =>
  ca?.state === 'stated' ? rows.filter((r) => r.address !== ca.value.toLowerCase()) : rows;

/** What the market module depends on. Deliberately ignores CA state. */
export const marketPlan = (register) => ({
  url: register.marketSource.state === 'stated' ? register.marketSource.url : null,
  intervalMs: 60000,
});

/** Which variant row #1 takes. */
export const ownRowVariant = (ca) => (ca.state === 'stated' ? 'live' : 'placeholder');

export async function withBackoff(fn, { retries = 4, base = 1000, factor = 2, max = 16000, signal, sleep } = {}) {
  const wait = sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    try {
      return await fn(signal);
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      lastErr = e;
      if (i === retries) break;
      const d = Math.min(max, base * factor ** i);
      await wait(d + Math.random() * d * 0.25);
    }
  }
  throw lastErr;
}

export const delays = (retries = 4, base = 1000, factor = 2, max = 16000) =>
  Array.from({ length: retries }, (_, i) => Math.min(max, base * factor ** i));
