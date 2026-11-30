export const DASH = '—';

export function fmtPrice(n) {
  if (n == null) return DASH;
  if (n >= 1000) return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (n >= 1) return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n === 0) return '$0.00';
  const decimals = Math.min(12, Math.max(4, 3 - Math.floor(Math.log10(n))));
  return '$' + n.toFixed(decimals);
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
export const fmtCompact = (n) => (n == null ? DASH : '$' + compact.format(n));

export const fmtPct = (n) => (n == null ? DASH : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(2) + '%');

export const dirClass = (n) => (n == null || n === 0 ? '' : n > 0 ? 'gain' : 'loss');
