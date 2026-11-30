// Gates: proves both CA branches, the register/link rules, and build-output invariants. Exit 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distArg = process.argv.find((a) => a.startsWith('--dist='));
const dist = path.resolve(root, distArg ? distArg.slice(7) : 'dist');
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);

const reg = await imp('src/js/register.js');
const mm = await imp('src/js/market-model.js');

let pass = 0, fail = 0;
const gate = (name, ok, detail = '') => {
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + detail}`);
};
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

/* ---- CA gate: both branches ---- */
const A = reg.classifyCA('');
const addrs = {
  lower: '0x' + 'ab12'.repeat(10),
  upper: '0x' + 'AB12'.repeat(10),
  mixed: '0x063f7cc5339f92a5fd7baf3d22233044fda1f327',
  zeros: '0x' + '0'.repeat(40),
  leadingZeros: '0x0000000000000000000000000000000000000001',
  allF: '0x' + 'f'.repeat(40),
};
gate('CA absent -> state absent', A.state === 'absent' && A.value === null);
gate('CA absent -> slot inert (not copyable)', reg.caSlotModel(A).copyable === false && reg.caSlotModel(A).mode === 'pending');
gate('shipped register ships CA absent', reg.register.ca.state === 'absent');
for (const [k, v] of Object.entries(addrs)) {
  const r = reg.classifyCA(v);
  gate(`0x hex accepted (${k}) — gate does not blanket-reject`, r.state === 'stated' && r.value === v);
}
gate('CA stated -> slot live, full address, copyable', (() => { const m = reg.caSlotModel(reg.classifyCA(addrs.mixed)); return m.mode === 'live' && m.copyable && m.text === addrs.mixed; })());
for (const bad of ['0x', '0x123', '0x' + 'g'.repeat(40), 'abc', '0x' + 'a'.repeat(41)]) {
  const r = reg.classifyCA(bad);
  gate(`malformed rejected as unconfirmed/inert (${bad.slice(0, 12)})`, r.state === 'unconfirmed' && !reg.caSlotModel(r).copyable);
}

/* ---- register / link rule ---- */
gate('X stated -> href equals stored URL', reg.hrefOf(reg.register.x) === 'https://x.com/offtrack_markets');
gate('X handle derived from URL', reg.handleOf(reg.register.x) === '@offtrack_markets');
gate('GitHub absent -> no href, no handle', reg.hrefOf(reg.register.github) === null && reg.handleOf(reg.register.github) === null);
gate('unconfirmed record -> no href', reg.hrefOf({ state: 'unconfirmed', url: 'https://x.com/a' }) === null);

/* ---- market independence + own-token logic ---- */
const planAbsent = mm.marketPlan({ ...reg.register, ca: reg.classifyCA('') });
const planStated = mm.marketPlan({ ...reg.register, ca: reg.classifyCA(addrs.mixed) });
gate('market plan identical for CA absent vs stated', JSON.stringify(planAbsent) === JSON.stringify(planStated));
gate('market plan reads marketSource record only', planAbsent.url === reg.register.marketSource.url && planAbsent.intervalMs === 60000);
gate('row #1 variant: absent -> placeholder (brand logo)', mm.ownRowVariant(A) === 'placeholder');
gate('row #1 variant: stated -> live', mm.ownRowVariant(reg.classifyCA(addrs.mixed)) === 'live');
const pairs = [{ volume: { h24: 10 }, id: 'a' }, { volume: { h24: 900 }, id: 'b' }, { volume: { h24: '55' }, id: 'c' }];
gate('pair selection: volume.h24 desc, take [0]', mm.selectPair(pairs).id === 'b');
gate('pair selection: empty -> null', mm.selectPair([]) === null);
const sample = {
  data: [
    { attributes: { name: 'A / H', base_token_price_usd: '1.5', price_change_percentage: { h24: '-3.2' }, volume_usd: { h24: '100' }, reserve_in_usd: '9' }, relationships: { base_token: { data: { id: 'elysium_0xAAA' } } } },
    { attributes: { name: 'A / W', base_token_price_usd: '1.5', price_change_percentage: { h24: '-3.2' }, volume_usd: { h24: '300' }, reserve_in_usd: '9' }, relationships: { base_token: { data: { id: 'elysium_0xaaa' } } } },
    { attributes: { name: 'B / H', base_token_price_usd: '2', price_change_percentage: { h24: '4' }, volume_usd: { h24: '200' }, reserve_in_usd: '5' }, relationships: { base_token: { data: { id: 'elysium_0xbbb' } } } },
  ],
  included: [{ type: 'token', attributes: { address: '0xaaa', symbol: 'AAA', name: 'Alpha', image_url: null } }],
};
const parsed = mm.parseTrending(sample);
gate('trending: one row per token, volume desc', parsed.length === 2 && parsed[0].symbol === 'AAA' && parsed[0].volume24h === 300 && parsed[1].volume24h === 200);
gate('trending: null image kept null (letter tile path)', parsed[0].image === null);
gate('dedup: own token removed from trending when stated', mm.dedupeOwn(parsed, reg.classifyCA('0x' + 'a'.repeat(3) + '0'.repeat(37))).length === 2 && mm.dedupeOwn(parsed.map((r) => ({ ...r, address: addrs.mixed })), reg.classifyCA(addrs.mixed)).length === 0);
gate('dedup: no-op when CA absent', mm.dedupeOwn(parsed, A).length === 2);
gate('backoff schedule is exponential and capped', JSON.stringify(mm.delays(5)) === '[1000,2000,4000,8000,16000]');
{
  let n = 0;
  const slept = [];
  const r = await mm.withBackoff(async () => { if (++n < 3) throw new Error('x'); return 'ok'; }, { sleep: async (ms) => slept.push(ms), retries: 4 });
  gate('backoff retries then succeeds', r === 'ok' && n === 3 && slept.length === 2);
  let threw = false;
  try { await mm.withBackoff(async () => { throw new Error('down'); }, { sleep: async () => {}, retries: 2 }); } catch { threw = true; }
  gate('backoff gives up after retries (caller keeps last good data)', threw);
}

/* ---- source hygiene ---- */
const srcFiles = walk(path.join(root, 'src'));
const hexHits = srcFiles.filter((f) => !f.endsWith('tokens.css')).filter((f) => /#[0-9a-fA-F]{3,8}\b/.test(fs.readFileSync(f, 'utf8')) && /#[0-9a-fA-F]{3,8}\b(?!["'\w-])/.test(fs.readFileSync(f, 'utf8').replace(/href="#\w+"/g, '').replace(/\$\('#\w+'\)|getElementById\('\w+'\)/g, '')));
gate('colour literals live only in tokens.css', hexHits.length === 0, hexHits.join(', '));
gate('no ch units in CSS', !srcFiles.filter((f) => f.endsWith('.css')).some((f) => /\d(\.\d+)?ch\b/.test(fs.readFileSync(f, 'utf8'))));
gate('repo hygiene: no CLAUDE.md / .claude / AI attribution files', !fs.existsSync(path.join(root, 'CLAUDE.md')) && !fs.existsSync(path.join(root, '.claude')));
gate('repo files present (README, whitepaper, LICENSE)', ['README.md', 'docs/whitepaper.md', 'LICENSE'].every((f) => fs.existsSync(path.join(root, f))));
gate('LICENSE is MIT, OFFTRACK, 2026', /MIT License/.test(fs.readFileSync(path.join(root, 'LICENSE'), 'utf8')) && /Copyright \(c\) 2026 OFFTRACK/.test(fs.readFileSync(path.join(root, 'LICENSE'), 'utf8')));
const noAttr = ['README.md', 'docs/whitepaper.md', 'LICENSE'].every((f) => !/claude|anthropic|generated (by|with)|co-authored/i.test(fs.readFileSync(path.join(root, f), 'utf8')));
gate('no AI attribution in repo docs', noAttr);

/* ---- dist invariants ---- */
gate('dist/ exists with index.html', fs.existsSync(path.join(dist, 'index.html')));
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]).filter((u) => !/^(https?:)?\/\//.test(u));
const missing = refs.filter((u) => !fs.existsSync(path.join(dist, u)));
gate('every local asset referenced by index.html exists in dist/', missing.length === 0, missing.join(', '));
gate('logo file in dist/ and referenced with correct relative path', fs.existsSync(path.join(dist, 'brand/logo.png')) && /src="brand\/logo\.png"/.test(html) && /src="brand\/logo-sm\.png"/.test(html) && fs.statSync(path.join(dist, 'brand/logo.png')).size > 10000);
gate('no leading-slash asset paths (relative deploy)', !/(?:src|href)="\/(?!\/)/.test(html));
const fav = fs.readFileSync(path.join(dist, 'favicon.svg'), 'utf8');
gate('favicon.svg is 32x32 pixel-grid trace', /width="32" height="32" viewBox="0 0 32 32"/.test(fav) && (fav.match(/<rect /g) || []).length > 100);
gate('theme-color placeholder resolved', !html.includes('%%THEME%%'));
const rawX = html.includes('href="https://x.com/') ;
gate('no hard-coded social hrefs in HTML (register-driven)', !rawX);
const dateRe = /\b(19|20)\d{2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}\b|\b\d{1,2}:\d{2}\b|\b(as of|checked|updated|ago)\b|toLocale(Date|Time)String|new Date|Date\.now/i;
const visible = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ');
gate('no dates/timestamps in visible page text', !dateRe.test(visible), visible.match(dateRe)?.[0]);
const jsAll = walk(path.join(dist, 'js')).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
gate('no date/time APIs or strings in shipped JS', !/new Date|Date\.now|toLocale(Date|Time)String|toISOString|\b(as of|checked)\b/i.test(jsAll));

console.log(`\nGATES: ${pass + fail} total, ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
