// Coins that are launched on Raydium LaunchLab together with a chain: what the person prepared (coins/<mint>.json and its picture), and the look at Solana.
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { b58, sha, unb58 } from './bytes.mjs'; import { Say, face } from './rules.mjs'; import { safe } from './store.mjs';
export const LAUNCHLAB = 'LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj', WSOL = 'So11111111111111111111111111111111111111112';
const POOL = Buffer.from([247, 237, 227, 245, 215, 195, 222, 70]), HOLD = 15 * 60000, /** a coin that joins a chain: the signature of a wallet is too old by then */ HOLD_JOIN = 3 * 60000, DAY = 864e5, MAX_PIC = 200 * 1024, MAX_WAITING = 300, KIND = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

// ---- the address of a pool
const P = 2n ** 255n - 19n, mod = (a) => ((a % P) + P) % P, pow = (a, e) => { let r = 1n; for (a = mod(a); e; e >>= 1n) { if (e & 1n) r = (r * a) % P; a = (a * a) % P; } return r; }, D = mod(-121665n * pow(121666n, P - 2n));
/** is this a point on ed25519, so somebody could have a key for it? x² = (y² - 1) / (dy² + 1) needs a root */
export function onCurve(bytes) { const b = Buffer.from(bytes).reverse(); b[0] &= 127; const y = BigInt('0x' + b.toString('hex')), y2 = mod(y * y), x2 = mod((y2 - 1n) * pow(D * y2 + 1n, P - 2n)); return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n; }
export function pda(seeds, program) { for (let bump = 255; bump >= 0; bump--) { const h = sha(...seeds, Buffer.from([bump]), unb58(program), 'ProgramDerivedAddress'); if (!onCurve(h)) return b58(h); } throw new Error('no address'); }
export const poolOf = (mint) => pda([Buffer.from('pool'), unb58(mint), unb58(WSOL)], LAUNCHLAB);
export function address(v, label) { if (typeof v !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v) || unb58(v)?.length !== 32) throw new Say(`${label} is not right.`); return v; }

/** what the bytes of a picture say: { type, w, h }. null = not a JPEG, PNG or WebP */
export function picture(b) {
  try {
    if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && b.toString('latin1', 12, 16) === 'IHDR') return { type: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) for (let at = 2; b[at] === 0xff;) { const k = b[at + 1]; if (k === 0xff) { at++; continue; } if (k >= 0xc0 && k <= 0xcf && k !== 0xc4 && k !== 0xc8 && k !== 0xcc) return { type: 'jpg', h: b.readUInt16BE(at + 5), w: b.readUInt16BE(at + 7) }; if (k === 0xda || k === 0xd9) return null; at += 2 + b.readUInt16BE(at + 2); }
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
      const k = b.toString('latin1', 12, 16); if (k === 'VP8X') return { type: 'webp', w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1 };
      if (k === 'VP8L' && b[20] === 0x2f) { const v = b.readUInt32LE(21); return { type: 'webp', w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 }; } if (k === 'VP8 ' && b.readUIntBE(23, 3) === 0x9d012a) return { type: 'webp', w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    }
  } catch { /* shorter than it says */ } return null;
}
/** name, ticker, sentence, links and picture of a coin, checked and cleaned */
export function coinFace(o) {
  const f = face(o);
  if (!f.named) throw new Say('The name is missing.'); if (!f.ticker) throw new Say('The ticker is missing.'); if (Buffer.byteLength(f.name) > 32) throw new Say('The name is too long for Solana. Use fewer or simpler letters.');
  const { image } = o; if (typeof image !== 'string' || !image) throw new Say('The picture is missing.'); if (image.length > Math.ceil(MAX_PIC / 3) * 4) throw new Say('The picture can have at most 200 KB.', 413); if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image)) throw new Say('The picture is not in the right shape.');
  const pic = Buffer.from(image, 'base64'), p = picture(pic); if (pic.length > MAX_PIC) throw new Say('The picture can have at most 200 KB.', 413); if (!p) throw new Say('The picture has to be a JPEG, PNG or WebP.'); if (!p.w || p.w !== p.h || p.w > 4096) throw new Say('The picture has to be a square, at most 4096 pixels wide.');
  return { f, pic, type: p.type };
}
/** everything a person sends before the launch, checked and cleaned */
export function readCoin(o) {
  face(o); const mint = address(o.mint, 'The address of the coin'), wallet = address(o.wallet, 'The wallet address'), by = o.by == null ? '' : address(o.by, 'The address of the starter'), { f, pic, type } = coinFace(o);
  return { coin: { mint, wallet, by, slug: f.slug, name: f.name, ticker: f.ticker, about: f.about, links: f.links, type }, pic };
}

/** throws when this is not the pool of this coin, made with our settings by this creator. Answers its bytes */
export function rightPool(a, { mint, platform, creator }) {
  const d = Buffer.from(String(a.data?.[0] ?? ''), 'base64'), key = (at) => b58(d.subarray(at, at + 32));
  if (a.owner !== LAUNCHLAB || d.length < 429 || !d.subarray(0, 8).equals(POOL)) throw new Say('This coin was not launched on Raydium LaunchLab.', 403); if (key(205) !== mint || key(237) !== WSOL) throw new Say('Solana shows another coin at this place.', 403);
  if (key(173) !== platform) throw new Say('This coin was not launched with the settings of Fork.', 403); if (key(333) !== creator) throw new Say('This coin was launched by another wallet.', 403); return d;
}
/** stands in the data of every coin that came out of a hard fork */
export const COMMUNITY = "Started by the community. Not made by the old coin's team.";
export class Coins {
  /** born: [mint, slug] of every coin whose chain is on the disk */
  constructor({ dir, solana, platform, url, born, log = () => {} }) {
    /** which hard fork holds this slug, '' = none. Set when hard forks are open */ this.split = () => '';
    Object.assign(this, { dir, solana, platform: address(platform, 'COIN_PLATFORM'), url: url.replace(/\/+$/, ''), log }); this.chain = new Map(born); this.all = new Map(); mkdirSync(dir, { recursive: true });
    for (const n of readdirSync(dir)) if (n.startsWith('.new-')) rmSync(join(dir, n)); else if (/^\w{32,44}\.json$/.test(n)) try { const c = JSON.parse(readFileSync(join(dir, n), 'utf8')); if (`${c.mint}.json` !== n) throw new Error('another coin is in the file'); this.all.set(c.mint, c); } catch (e) { log('coin cannot be read', n, e.message); }
  }
  write(name, data) { const t = join(this.dir, `.new-${name}`); safe(t, data); renameSync(t, join(this.dir, name)); }
  save(c) { this.write(`${c.mint}.json`, JSON.stringify(c)); this.all.set(c.mint, c); }
  drop(c) { this.all.delete(c.mint); rmSync(join(this.dir, `${c.mint}.json`), { force: true }); rmSync(join(this.dir, `${c.mint}.${c.type}`), { force: true }); }
  /** prepared, and the chain does not run yet */
  waiting() { return [...this.all.values()].filter((c) => !this.chain.has(c.mint)); }
  held() { const now = Date.now(); return this.waiting().filter((c) => (c.until > now || c.run?.state === 'sending' || c.run?.state === 'open') && !c.split); }
  /** nobody else may take the slug while a person signs, or while a hard fork holds it. by: the same browser may, for example when the person said no in the wallet and tries again */
  free(slug, mint = '', by = '', split = '', join = false) { const s = this.split(slug); if (s && s !== split) throw new Say(`The name ${slug} is kept for a hard fork. Pick another one.`, 409); if (this.held().some((c) => c.slug === slug && c.mint !== mint && !(by && c.by === by))) throw new Say(join ? 'Somebody is launching this coin right now. Look again in a few minutes.' : `Somebody is launching a coin with the name ${slug} right now. Pick another one.`, 409); }
  /** the pool account as Solana has it, or null */
  async pool(mint, commitment) { return this.look(poolOf(mint), commitment); }
  /** is it on Solana? A coin with a pair has no launch curve, so the coin itself is looked at */
  there(c, commitment) { return c.pair ? this.look(c.mint, commitment) : this.pool(c.mint, commitment); }
  async look(at, commitment) { const r = await this.solana.ask('getAccountInfo', [at, { encoding: 'base64', commitment }]); if (!r || !('value' in r)) throw new Say('Solana does not answer right now. Try again in a minute.', 503); return r.value; }
  /** taken(): throws when the chain could not start with this slug. Asked again after Solana answered */
  async prepare({ coin, pic }, taken) {
    const { mint } = coin, look = () => {
      taken(); this.free(coin.slug, mint, coin.by, coin.split, coin.join); const old = this.all.get(mint); if (old && (old.wallet !== coin.wallet || old.split !== coin.split)) throw new Say('This coin is prepared by another wallet.', 409); if (this.chain.has(mint) || old?.there || (old?.run && old.run.state !== 'failed')) throw new Say('This coin is already launched, so nothing about it can be changed.', 409);
      if (!old && this.waiting().filter((c) => !c.there).length >= MAX_WAITING) throw new Say('Many people are launching a coin right now. Try again later.', 503); return old;
    };
    // a coin that is already on Solana belongs to somebody: its picture and texts stay as they are
    look(); if (await this.there(coin, 'processed')) throw new Say('This coin is already launched, so nothing about it can be changed.', 409); const old = look(), now = Date.now(), c = { ...coin, made: now, until: now + (coin.join ? HOLD_JOIN : HOLD), there: false };
    // the new try takes the place of the earlier ones from this browser
    for (const q of this.held()) if (c.by && q.by === c.by && q.mint !== mint && !q.run) this.save({ ...q, until: now });
    this.write(`${mint}.${c.type}`, pic); this.save(c); if (old && old.type !== c.type) rmSync(join(this.dir, `${mint}.${old.type}`), { force: true }); return { uri: `${this.url}/coin/${mint}.json`, slug: c.slug, name: c.name, ticker: c.ticker, until: c.until };
  }
  /** is the coin really there, the way it was prepared? Throws the reason if not */
  async check(c) {
    if (c.pair) throw new Say('The chain of this coin starts by itself.', 409);
    const a = await this.pool(c.mint, 'confirmed'); if (!a) throw new Say('Solana does not show the coin yet.', 425); rightPool(a, { mint: c.mint, platform: this.platform, creator: c.wallet });
    if (!c.there && this.all.get(c.mint) === c) { c.there = true; this.save(c); } return { mint: c.mint, pool: poolOf(c.mint), wallet: c.wallet };
  }
  /** what wallets and Raydium read about the coin */
  data(c) {
    const { website, x, telegram } = c.links, full = (v, at) => v && (v.startsWith('https://') ? v : at + v.replace(/^@/, '')), links = { website, twitter: full(x, 'https://x.com/'), telegram: full(telegram, 'https://t.me/') };
    return { name: c.name, symbol: c.ticker, description: (c.split ? `${c.about && c.about.replace(/([^.!?])$/, '$1.') + ' '}${COMMUNITY}` : c.about) || undefined, image: `${this.url}/coin/${c.mint}.${c.type}`, external_url: website, ...links, extensions: links, chain: `https://buildonfork.com/c/${this.chain.get(c.mint) ?? c.slug}` };
  }
  /** answers GET /coin/<mint>, .json or the picture: [body, headers], or null */
  get(mint, end) {
    const c = this.all.get(mint), slug = this.chain.get(mint), cache = { 'cache-control': 'public, max-age=60' }; if (!end) return slug || c ? [{ state: slug ? 'live' : 'waiting', slug: slug ?? c.slug }, {}] : null;
    if (!c) return null; if (end === 'json') return [this.data(c), cache]; return end === c.type ? [readFileSync(join(this.dir, `${mint}.${end}`)), { ...cache, 'content-type': KIND[end], 'content-security-policy': "default-src 'none'" }] : null;
  }
  /** what was prepared a day ago and never became a coin goes. Solana is asked first, so the data of a real coin never goes */
  async sweep(now = Date.now()) { for (const c of this.waiting()) if (!c.there && !c.run && now - c.made > DAY) try { const a = await this.there(c, 'confirmed'); if (this.all.get(c.mint) !== c || this.chain.has(c.mint)) continue; if (a) { c.there = true; this.save(c); } else this.drop(c); } catch (e) { this.log('coin not looked at', c.mint, e.message); } }
}
