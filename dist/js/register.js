// REGISTER — every external fact is exactly one record.
// state: 'stated' | 'absent' | 'unconfirmed'. Absent/unconfirmed records render inert.
// Link rule: store the URL, derive the handle. No href is ever produced for an unstated record.

// The build replaces this literal only when OFFTRACK_CA is set (proof builds). Shipped value: empty.
const CA_VALUE = '';

const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** GATE: classify a raw contract-address string. Never blanket-rejects 0x hex. */
export function classifyCA(raw) {
  const v = typeof raw === 'string' ? raw.trim() : '';
  if (!v) return { state: 'absent', value: null };
  if (EVM_ADDRESS.test(v)) return { state: 'stated', value: v };
  return { state: 'unconfirmed', value: null };
}

export const register = {
  ca: classifyCA(CA_VALUE),
  x: { state: 'stated', url: 'https://x.com/offtrack_markets' },
  github: { state: 'absent', url: null },
  chain: {
    state: 'stated',
    name: 'Elysium',
    chainId: 99901,
    chainIdHex: '0x1863d',
    currency: 'HYPE',
    rpc: 'https://rpc.elysium.kinetiq.xyz',
    explorer: { state: 'stated', url: 'https://explorer.elysium.kinetiq.xyz' },
  },
  // Market follows ONLY this record. CA state has zero effect on it.
  marketSource: {
    state: 'stated',
    url: 'https://api.geckoterminal.com/api/v2/networks/elysium/trending_pools?include=base_token',
  },
  // Used only for the own-token row, and only when ca is stated.
  ownTokenSource: {
    state: 'stated',
    urlFor: (ca) => `https://api.dexscreener.com/token-pairs/v1/elysium/${ca}`,
  },
};

/** Derive a display handle from a stored URL. Null when the record is not stated. */
export function handleOf(record) {
  if (!record || record.state !== 'stated' || !record.url) return null;
  try {
    const seg = new URL(record.url).pathname.split('/').filter(Boolean)[0];
    return seg ? '@' + seg : null;
  } catch {
    return null;
  }
}

/** Link rule: href only for stated records. */
export function hrefOf(record) {
  return record && record.state === 'stated' && record.url ? record.url : null;
}

/** Describe how the CA slot renders. Pure, so both branches are testable. */
export function caSlotModel(ca) {
  if (ca.state === 'stated') return { mode: 'live', text: ca.value, copyable: true };
  if (ca.state === 'unconfirmed') return { mode: 'pending', text: 'Contract address under review', copyable: false };
  return { mode: 'pending', text: 'Contract address not announced yet', copyable: false };
}
