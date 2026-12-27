// Made by tools/pair-kit.mjs out of src/lib/pair-kit.ts. Do not change it here.
(process.env.NEXT_PUBLIC_CHAIN_URL || "http://127.0.0.1:4700").replace(/\/$/, "");
(process.env.NEXT_PUBLIC_SOLANA_RPC || "https://solana-rpc.publicnode.com,https://solana.publicnode.com,https://solana-mainnet.gateway.tatum.io").split(",").map((u) => u.trim().replace(/\/+$/, "")).filter(Boolean);
// src/lib/sha256.ts
const K = new Uint32Array(64);
const H0 = new Uint32Array(8);
{
	let n = 2, i = 0;
	const f = (x) => (x - Math.floor(x)) * 4294967296 | 0;
	while (i < 64) {
		let p = true;
		for (let d = 2; d * d <= n; d++) if (n % d === 0) {
			p = false;
			break;
		}
		if (p) {
			if (i < 8) H0[i] = f(Math.sqrt(n));
			K[i++] = f(Math.cbrt(n));
		}
		n++;
	}
}
new TextEncoder();
const W = new Int32Array(64);
const h = new Int32Array(8);
const KI = Int32Array.from(K);
const HI = Int32Array.from(H0);
Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
let buf = new Uint8Array(4096);
function sha256Bytes(...parts) {
	let len = 0;
	for (const p of parts) len += p.length;
	if (len + 72 > buf.length) buf = new Uint8Array(len + 4096);
	let o = 0;
	for (const p of parts) {
		buf.set(p, o);
		o += p.length;
	}
	const h = run(len), out = new Uint8Array(32);
	for (let i = 0; i < 32; i++) out[i] = h[i >> 2] >>> 24 - (i & 3) * 8;
	return out;
}
function run(len) {
	const end = len + 72 >> 6 << 6;
	buf.fill(0, len, end);
	buf[len] = 128;
	for (let i = 0, n = len * 8; i < 6; i++, n = Math.floor(n / 256)) buf[end - 1 - i] = n & 255;
	h.set(HI);
	for (let o = 0; o < end; o += 64) {
		for (let i = 0, q = o; i < 16; i++, q += 4) W[i] = buf[q] << 24 | buf[q + 1] << 16 | buf[q + 2] << 8 | buf[q + 3];
		for (let i = 16; i < 64; i++) {
			const x = W[i - 15], y = W[i - 2];
			W[i] = W[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + W[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10) | 0;
		}
		let a = h[0], c = h[1], d = h[2], e = h[3], f = h[4], g = h[5], j = h[6], k = h[7];
		for (let i = 0; i < 64; i++) {
			const t = k + ((f >>> 6 | f << 26) ^ (f >>> 11 | f << 21) ^ (f >>> 25 | f << 7)) + (f & g ^ ~f & j) + KI[i] + W[i] | 0, u = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & c ^ a & d ^ c & d) | 0;
			k = j;
			j = g;
			g = f;
			f = e + t | 0;
			e = d;
			d = c;
			c = a;
			a = t + u | 0;
		}
		h[0] += a;
		h[1] += c;
		h[2] += d;
		h[3] += e;
		h[4] += f;
		h[5] += g;
		h[6] += j;
		h[7] += k;
	}
	return h;
}
new TextEncoder();
new TextDecoder();
const fromB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const A58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58(b) {
	const d = [];
	for (const v of b) {
		let c = v;
		for (let i = 0; i < d.length; i++) {
			c += d[i] * 256;
			d[i] = c % 58;
			c = c / 58 | 0;
		}
		while (c) {
			d.push(c % 58);
			c = c / 58 | 0;
		}
	}
	let o = "";
	for (let i = 0; i < b.length && !b[i]; i++) o += "1";
	for (let i = d.length - 1; i >= 0; i--) o += A58[d[i]];
	return o;
}
function unb58(t) {
	const d = [];
	for (const ch of t) {
		let c = A58.indexOf(ch);
		if (c < 0) return null;
		for (let i = 0; i < d.length; i++) {
			c += d[i] * 58;
			d[i] = c & 255;
			c >>= 8;
		}
		while (c) {
			d.push(c & 255);
			c >>= 8;
		}
	}
	for (let i = 0; i < t.length && t[i] === "1"; i++) d.push(0);
	return Uint8Array.from(d.reverse());
}
// src/lib/burn.ts
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
new TextEncoder();
new TextDecoder("utf-8", { fatal: true });
const join = (...l) => {
	const o = new Uint8Array(l.reduce((n, p) => n + p.length, 0));
	let i = 0;
	for (const p of l) {
		o.set(p, i);
		i += p.length;
	}
	return o;
};
const short = (n) => {
	const o = [];
	do {
		o.push(n & 127 | (n > 127 ? 128 : 0));
		n >>= 7;
	} while (n);
	return Uint8Array.from(o);
};
const key32 = (t) => {
	const b = unb58(t);
	if (b?.length !== 32) throw new Error("This is not an address on Solana.");
	return b;
};
function parse(raw) {
	let i = 0;
	const bad = () => new Error("not a transaction"), take = (n) => {
		if (i + n > raw.length) throw bad();
		i += n;
		return raw.slice(i - n, i);
	}, byte = () => take(1)[0], length = () => {
		let n = 0;
		for (let k = 0; k < 3; k++) {
			const b = byte();
			n |= (b & 127) << 7 * k;
			if (!(b & 128)) {
				if (k && !b) throw bad();
				return n;
			}
		}
		throw bad();
	};
	const many = (n, f) => {
		if (n > raw.length) throw bad();
		return Array.from({ length: n }, f);
	};
	const sigs = many(length(), () => take(64)), start = i;
	let first = byte();
	const v0 = first === 128;
	if (first > 127 && !v0) throw bad();
	if (v0) first = byte();
	take(2);
	if (!sigs.length || sigs.length !== first) throw bad();
	const keys = many(length(), () => take(32));
	take(32);
	if (keys.length < first) throw bad();
	const list = many(length(), () => ({
		program: byte(),
		accounts: take(length()),
		data: take(length())
	}));
	const t = v0 ? many(length(), () => {
		const at = b58(take(32)), names = (n) => Array.from(take(n), (k) => `${at}:${k}`);
		return {
			w: names(length()),
			r: names(length())
		};
	}) : [];
	if (i !== raw.length) throw bad();
	return {
		sigs,
		keys,
		message: raw.slice(start),
		list,
		loaded: [...t.flatMap((x) => x.w), ...t.flatMap((x) => x.r)]
	};
}
// src/lib/launchlab.ts
const LAB = "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj";
const CURVE = "6s1xP3hpbAfFoNtUNF8mfHsjr2Bd97JxFJRWLbL6aHuX";
const PLATFORM = process.env.NEXT_PUBLIC_COIN_PLATFORM || "CS26bjsXG9GhrPs3q8cStjjRuix849wbTo3moMpuJidZ";
const WSOL = "So11111111111111111111111111111111111111112";
const enc$1 = new TextEncoder();
const P = (1n << 255n) - 19n;
const D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;
const pow = (b, e) => {
	let r = 1n;
	for (b %= P; e; e >>= 1n) {
		if (e & 1n) r = r * b % P;
		b = b * b % P;
	}
	return r;
};
function onCurve(k) {
	let y = 0n;
	for (let i = 31; i >= 0; i--) y = y << 8n | BigInt(i === 31 ? k[i] & 127 : k[i]);
	if (y >= P) return false;
	const y2 = y * y % P, u = (y2 - 1n + P) % P, v = (D * y2 + 1n) % P, x2 = u * pow(v, P - 2n) % P;
	return x2 === 0n ? !(k[31] & 128) : pow(x2, (P - 1n) / 2n) === 1n;
}
function pda(seeds, program) {
	for (let bump = 255; bump >= 0; bump--) {
		const a = sha256Bytes(...seeds, Uint8Array.of(bump), program, enc$1.encode("ProgramDerivedAddress"));
		if (!onCurve(a)) return a;
	}
	throw new Error("no address");
}
const poolOf = (mint, quote = WSOL) => b58(pda([
	enc$1.encode("pool"),
	key32(mint),
	key32(quote)
], key32(LAB)));
// src/lib/pair-tx.ts
const CLMM = "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK";
const CPMM = "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C";
const LOCK = "LockrWmn6K5twhz3y9w1dQERbmgSaRkfnTeTKbpofwE";
const ROUTER = "routeUGWgWzqBWFcrCfv8tritsqukccJPu3q5GPP3xS";
const TOKEN22 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const SYSTEM = "11111111111111111111111111111111";
const RENT = "SysvarRent111111111111111111111111111111111";
const META = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";
const BUDGET = "ComputeBudget111111111111111111111111111111";
const TABLES = "AddressLookupTab1e1111111111111111111111111";
const ONE_PERCENT = "A1BBtTYJd4i3xU8D6Tc2FzU6ZN4oXZWXKZnCxwbHXr8x";
const SPACING = 120;
const ARRAY = 7200;
const TOP = 443520;
const SUPPLY = 10n ** 15n;
const enc = new TextEncoder();
const seen = new Map();
const cat = (s) => typeof s === "string" ? enc.encode(s) : s;
function pdaOf(program, ...seeds) {
	const l = seeds.map(cat), k = program + l.map((s) => ":" + b58(s)).join(""), old = seen.get(k);
	if (old) return old;
	for (let bump = 255; bump >= 0; bump--) {
		const a = sha256Bytes(...l, Uint8Array.of(bump), key32(program), enc.encode("ProgramDerivedAddress"));
		if (!onCurve(a)) {
			const t = b58(a);
			if (seen.size > 4e3) seen.clear();
			seen.set(k, t);
			return t;
		}
	}
	throw new Error("no address");
}
const ataOf = (owner, mint, program = TOKEN) => pdaOf(ATA, key32(owner), key32(program), key32(mint));
const i32be = (n) => {
	const b = new Uint8Array(4);
	new DataView(b.buffer).setInt32(0, n);
	return b;
};
const isFirst = (a, b) => {
	const x = key32(a), y = key32(b);
	for (let i = 0; i < 32; i++) if (x[i] !== y[i]) return x[i] < y[i];
	return false;
};
function pairPool(child, parent, config = ONE_PERCENT) {
	if (!isFirst(child, parent)) throw new Error("The address of the new coin has to come before the one of its pair.");
	const pool = pdaOf(CLMM, "pool", key32(config), key32(child), key32(parent)), k = key32(pool);
	return {
		pool,
		vault0: pdaOf(CLMM, "pool_vault", k, key32(child)),
		vault1: pdaOf(CLMM, "pool_vault", k, key32(parent)),
		seenAt: pdaOf(CLMM, "observation", k),
		bitmap: pdaOf(CLMM, "pool_tick_array_bitmap_extension", k)
	};
}
const arrayStart = (tick) => Math.floor(tick / ARRAY) * ARRAY;
const arrayOf = (pool, start) => pdaOf(CLMM, "tick_array", key32(pool), i32be(start));
const position = (nft) => pdaOf(CLMM, "position", key32(nft));
const KEEPER = "kN1kEznaF5Xbd8LYuqtEFcxzWSBk5Fv6ygX6SqEGJVy";
const Q64 = 1n << 64n;
const STEPS = [
	18445821805675395072n,
	18444899583751176192n,
	18443055278223355904n,
	18439367220385607680n,
	18431993317065453568n,
	18417254355718170624n,
	18387811781193609216n,
	18329067761203558400n,
	18212142134806163456n,
	17980523815641700352n,
	17526086738831433728n,
	16651378430235570176n,
	15030750278694412288n,
	12247334978884435968n,
	8131365268886854656n,
	3584323654725218816n,
	696457651848324352n,
	26294789957507116n,
	37481735321082n
];
function rootAt(tick) {
	const a = Math.abs(tick);
	let r = Q64;
	STEPS.forEach((s, i) => {
		if (a & 1 << i) r = r * s >> 64n;
	});
	return tick > 0 ? ((1n << 128n) - 1n) / r : r;
}
function startAt(price) {
	const low = Math.round(Math.log(price) / Math.log(1.0001) / 120) * 120;
	if (!(Math.abs(low) < 383520)) throw new Error("This starting price does not work.");
	return {
		low,
		high: TOP,
		root: rootAt(low)
	};
}
const startPrice = (s) => 1.0001 ** s.low;
function liquidityFor(s, amount) {
	const a = rootAt(s.low), b = rootAt(s.high), l = (amount - 2n) * a / Q64 * b / (b - a);
	return l - l / 1000000000n - 1n;
}
const SHARES = [
	50n,
	25n,
	25n
];
function compile(payer, list, blockhash, tables = []) {
	const flags = new Map([[payer, {
		s: true,
		w: true,
		p: false
	}]]), add = (k, s, w, p) => {
		const o = flags.get(k);
		if (o) {
			o.s ||= s;
			o.w ||= w;
			o.p ||= p;
		} else flags.set(k, {
			s,
			w,
			p
		});
	};
	for (const x of list) {
		for (const [k, f = ""] of x.keys) add(k, f.includes("s"), f.includes("w"), false);
		add(x.program, false, false, true);
	}
	const all = [...flags], fixed = all.filter(([, f]) => f.s || f.p), rest = all.filter(([, f]) => !f.s && !f.p), used = tables.map((t) => ({
		t,
		w: [],
		r: [],
		wk: [],
		rk: []
	}));
	for (const [k, f] of rest) {
		const u = used.find((x) => x.t.list.includes(k));
		if (!u) {
			fixed.push([k, f]);
			continue;
		}
		const i = u.t.list.indexOf(k);
		if (f.w) {
			u.w.push(i);
			u.wk.push(k);
		} else {
			u.r.push(i);
			u.rk.push(k);
		}
	}
	const pick = (s, w) => fixed.filter(([, f]) => f.s === s && f.w === w).map(([k]) => k), sw = pick(true, true), sr = pick(true, false), w = pick(false, true), r = pick(false, false), live = used.filter((u) => u.w.length + u.r.length), here = [
		...sw,
		...sr,
		...w,
		...r
	], keys = [
		...here,
		...live.flatMap((u) => u.wk),
		...live.flatMap((u) => u.rk)
	], at = new Map(keys.map((k, i) => [k, i]));
	if (keys.length > 256) throw new Error("Too many addresses.");
	return {
		message: join(Uint8Array.of(128, sw.length + sr.length, sr.length, r.length), short(here.length), ...here.map(key32), key32(blockhash), short(list.length), ...list.flatMap((x) => [
			Uint8Array.of(at.get(x.program)),
			short(x.keys.length),
			Uint8Array.from(x.keys, ([k]) => at.get(k)),
			short(x.data.length),
			x.data
		]), short(live.length), ...live.flatMap((u) => [
			key32(u.t.at),
			short(u.w.length),
			Uint8Array.from(u.w),
			short(u.r.length),
			Uint8Array.from(u.r)
		])),
		signers: [...sw, ...sr],
		keys
	};
}
const withAll = (message, signers, sigs = {}) => join(short(signers.length), ...signers.map((s) => sigs[s] ?? new Uint8Array(64)), message);
const MOST = 1232;
const num = (bytes, ...l) => {
	const b = new Uint8Array(l.length * bytes);
	l.forEach((n, i) => {
		let v = BigInt.asUintN(bytes * 8, BigInt(n));
		for (let k = 0; k < bytes; k++) {
			b[i * bytes + k] = Number(v & 255n);
			v >>= 8n;
		}
	});
	return b;
};
const u64 = (...l) => num(8, ...l);
const text = (t) => {
	const b = enc.encode(t);
	return join(num(4, b.length), b);
};
const budget = (units, price = 150000n) => [{
	program: BUDGET,
	keys: [],
	data: join(Uint8Array.of(2), num(4, units))
}, {
	program: BUDGET,
	keys: [],
	data: join(Uint8Array.of(3), u64(price))
}];
const makeAta = (payer, owner, mint, program = TOKEN) => ({
	program: ATA,
	keys: [
		[payer, "ws"],
		[ataOf(owner, mint, program), "w"],
		[owner],
		[mint],
		[SYSTEM],
		[program]
	],
	data: Uint8Array.of(1)
});
const sendSol = (from, to, lamports) => ({
	program: SYSTEM,
	keys: [[from, "ws"], [to, "w"]],
	data: join(num(4, 2), u64(lamports))
});
const syncSol = (account) => ({
	program: TOKEN,
	keys: [[account, "w"]],
	data: Uint8Array.of(17)
});
const closeAccount = (account, owner) => ({
	program: TOKEN,
	keys: [
		[account, "w"],
		[owner, "w"],
		[owner, "s"]
	],
	data: Uint8Array.of(9)
});
const tableAt = (wallet, slot) => pdaOf(TABLES, key32(wallet), num(8, slot));
const sharesOf = (l) => l.nfts.map((nft, i) => ({
	nft,
	key: l.keys[i],
	owner: l.owners[i],
	held: ataOf(l.wallet, nft, TOKEN22),
	place: position(nft),
	kept: ataOf(KEEPER, nft, TOKEN22),
	lock: pdaOf(LOCK, "locked_position", key32(l.keys[i])),
	right: ataOf(l.owners[i], l.keys[i]),
	meta: pdaOf(META, "metadata", key32(META), key32(l.keys[i]))
}));
function tableOf(l) {
	const p = pairPool(l.mint, l.parent), s = sharesOf(l), list = [
		p.pool,
		p.vault0,
		p.vault1,
		p.seenAt,
		l.mint,
		l.parent,
		arrayOf(p.pool, arrayStart(l.start.low)),
		arrayOf(p.pool, arrayStart(l.start.high)),
		ONE_PERCENT,
		CLMM,
		TOKEN,
		TOKEN22,
		SYSTEM,
		RENT,
		ATA,
		p.bitmap,
		ataOf(l.wallet, l.mint),
		ataOf(l.wallet, l.parent),
		...s.flatMap((x) => [x.held, x.place]),
		META,
		KEEPER
	];
	return {
		at: tableAt(l.wallet, l.slot),
		list: [...new Set(list)]
	};
}
const grow = (l, table, list) => ({
	program: TABLES,
	keys: [
		[table, "w"],
		[l.wallet, "s"],
		[l.wallet, "ws"],
		[SYSTEM]
	],
	data: join(num(4, 2), num(8, list.length), ...list.map(key32))
});
function launchSteps(l) {
	const p = pairPool(l.mint, l.parent), t = tableOf(l), own = ataOf(l.wallet, l.mint), other = ataOf(l.wallet, l.parent), meta = pdaOf(META, "metadata", key32(META), key32(l.mint)), lo = arrayStart(l.start.low), hi = arrayStart(l.start.high), s = sharesOf(l);
	const coin = [
		{
			program: SYSTEM,
			keys: [[l.wallet, "ws"], [l.mint, "ws"]],
			data: join(num(4, 0), u64(1461600n, 82n), key32(TOKEN))
		},
		{
			program: TOKEN,
			keys: [[l.mint, "w"]],
			data: join(Uint8Array.of(20, 6), key32(l.wallet), Uint8Array.of(0))
		},
		{
			program: META,
			keys: [
				[meta, "w"],
				[l.mint],
				[l.wallet, "s"],
				[l.wallet, "ws"],
				[l.wallet, "s"],
				[SYSTEM]
			],
			data: join(Uint8Array.of(33), text(l.name), text(l.ticker), text(l.uri), Uint8Array.of(0, 0, 0, 0, 0, 0, 0))
		},
		makeAta(l.wallet, l.wallet, l.mint),
		{
			program: TOKEN,
			keys: [
				[l.mint, "w"],
				[own, "w"],
				[l.wallet, "s"]
			],
			data: join(Uint8Array.of(7), u64(SUPPLY))
		},
		{
			program: TOKEN,
			keys: [[l.mint, "w"], [l.wallet, "s"]],
			data: Uint8Array.of(6, 0, 0)
		}
	];
	const table = [{
		program: TABLES,
		keys: [
			[t.at, "w"],
			[l.wallet, "s"],
			[l.wallet, "ws"],
			[SYSTEM]
		],
		data: join(num(4, 0), num(8, l.slot), Uint8Array.of(bumpOf(t.at, l.wallet, l.slot)))
	}, grow(l, t.at, t.list)];
	const pool = [makeAta(l.wallet, l.wallet, l.parent), {
		program: CLMM,
		keys: [
			[l.wallet, "ws"],
			[ONE_PERCENT],
			[p.pool, "w"],
			[l.mint],
			[l.parent],
			[p.vault0, "w"],
			[p.vault1, "w"],
			[p.seenAt, "w"],
			[p.bitmap, "w"],
			[TOKEN],
			[TOKEN],
			[SYSTEM],
			[RENT]
		],
		data: join(Uint8Array.of(233, 146, 209, 142, 207, 104, 64, 188), num(16, l.start.root), u64(0n))
	}];
	s.forEach((x, i) => {
		const amount = SUPPLY * SHARES[i] / 100n;
		pool.push({
			program: CLMM,
			keys: [
				[l.wallet, "ws"],
				[l.wallet],
				[x.nft, "ws"],
				[x.held, "w"],
				[p.pool, "w"],
				[CLMM],
				[arrayOf(p.pool, lo), "w"],
				[arrayOf(p.pool, hi), "w"],
				[x.place, "w"],
				[own, "w"],
				[other, "w"],
				[p.vault0, "w"],
				[p.vault1, "w"],
				[RENT],
				[SYSTEM],
				[TOKEN],
				[ATA],
				[TOKEN22],
				[l.mint],
				[l.parent]
			],
			data: join(Uint8Array.of(77, 255, 174, 82, 125, 29, 201, 46), num(4, l.start.low, l.start.high, lo, hi), num(16, liquidityFor(l.start, amount)), u64(amount, 0n), Uint8Array.of(0, 0))
		});
	});
	return [
		{
			what: "coin",
			ixs: [...budget(2e5), ...coin],
			tables: []
		},
		{
			what: "table",
			ixs: table,
			tables: []
		},
		{
			what: "pool",
			ixs: [...budget(7e5), ...pool],
			tables: [t]
		},
		{
			what: "lock",
			ixs: [...budget(5e5), ...lockSteps(l)],
			tables: [t]
		}
	];
}
const lockSteps = (l) => sharesOf(l).map((x) => ({
	program: LOCK,
	keys: [
		[KEEPER],
		[l.wallet, "ws"],
		[l.wallet, "s"],
		[x.owner],
		[x.held, "w"],
		[x.place],
		[x.nft],
		[x.kept, "w"],
		[x.lock, "w"],
		[x.key, "ws"],
		[x.right, "w"],
		[x.meta, "w"],
		[META],
		[ATA],
		[RENT],
		[TOKEN],
		[TOKEN22],
		[SYSTEM]
	],
	data: Uint8Array.of(188, 37, 179, 131, 82, 150, 84, 73, 0)
}));
function bumpOf(at, wallet, slot) {
	for (let b = 255; b >= 0; b--) if (b58(sha256Bytes(key32(wallet), num(8, slot), Uint8Array.of(b), key32("AddressLookupTab1e1111111111111111111111111"), enc.encode("ProgramDerivedAddress"))) === at) return b;
	throw new Error("no table");
}
// src/lib/pair-trade.ts
const MOST_LEVELS = 4;
const NORMAL = "2LUhdN19zFJU7fUjWyRB5CfHmGSsA32NhL7qHmNj2rnB";
const M = 1000000n;
const LEVEL_FEE = 1e4;
const at$1 = (d, i) => b58(d.subarray(i, i + 32));
const n$1 = (d, i, bytes = 8) => {
	let v = 0n;
	for (let k = bytes - 1; k >= 0; k--) v = v << 8n | BigInt(d[i + k]);
	return v;
};
const begins = (d, size) => !!d && d.length >= size && [
	247,
	237,
	227,
	245,
	215,
	195,
	222,
	70
].every((v, i) => d[i] === v);
function readLevel(pool, d, mint, low) {
	if (!begins(d, 1544) || at$1(d, 73) !== mint) throw new Error("This coin has no pool.");
	const l = {
		mint,
		parent: at$1(d, 105),
		pool,
		vault0: at$1(d, 137),
		vault1: at$1(d, 169),
		seenAt: at$1(d, 201),
		liquidity: n$1(d, 237, 16),
		root: n$1(d, 253, 16),
		tick: Number(BigInt.asIntN(32, n$1(d, 269, 4))),
		bits: d.slice(904, 1032),
		open: !(d[389] & 16)
	};
	if (!l.liquidity && l.tick < low) {
		const s = startAt(startPrice({ low }));
		l.root = rootAt(low);
		l.liquidity = SHARES.reduce((a, p) => a + liquidityFor(s, SUPPLY * p / 100n), 0n);
	}
	return l;
}
function arraysFor(l, down, most = 3) {
	const size = 7200, has = (start) => {
		const i = start / size + 512;
		return i >= 0 && i < 1024 && !!(l.bits[i >> 3] & 1 << (i & 7));
	}, out = [];
	let s = arrayStart(l.tick);
	for (let k = 0; k < 1024 && out.length < most; k++, s += down ? -7200 : size) if (has(s)) out.push(arrayOf(l.pool, s));
	return out;
}
const normalPool = (mint) => pdaOf(CPMM, "pool", key32(NORMAL), key32(WSOL), key32(mint));
const normalVault = (pool, mint) => pdaOf(CPMM, "pool_vault", key32(pool), key32(mint));
async function loadRoute(ask, way, wallet) {
	const { root: main, levels } = way, curve = poolOf(main), pool = normalPool(main), sv = normalVault(pool, WSOL), cv = normalVault(pool, main), mints = [main, ...levels.map((l) => l.mint)], pools = levels.map((l, i) => pairPool(l.mint, mints[i]).pool), keys = [
		curve,
		pool,
		sv,
		cv,
		NORMAL,
		PLATFORM,
		CURVE,
		...pools,
		...levels.map((l) => l.table),
		...wallet ? [
			wallet,
			ataOf(wallet, WSOL),
			...mints.map((m) => ataOf(wallet, m))
		] : []
	];
	if (levels.length > 4) throw new Error("This coin is too many levels deep.");
	const got = await ask(keys), d = (k) => got[keys.indexOf(k)]?.data ?? null, p = d(pool), c = d(curve), rate = (k, i) => {
		const b = d(k);
		if (!b) throw new Error("Solana does not show the fees.");
		return Number(n$1(b, i));
	};
	let root;
	if (begins(p, 637) && d(sv) && d(cv)) {
		const own = (v, i) => n$1(d(v), 64) - n$1(p, 341 + i) - n$1(p, 357 + i) - n$1(p, 397 + i), side = p[389], on = p[390] === 1;
		if (on && side !== 1) throw new Error("The fees of this pool work in another way.");
		if (p[329] & 4) throw new Error("This pool is closed right now.");
		root = {
			kind: "pool",
			mint: main,
			pool,
			solVault: sv,
			coinVault: cv,
			seenAt: at$1(p, 296),
			sol: own(sv, 0),
			coin: own(cv, 8),
			fee: {
				sol: on ? rate(NORMAL, 108) : 0,
				in: rate(NORMAL, 12)
			}
		};
	} else {
		if (!begins(c, 429) || c[17] !== 0) throw new Error("This coin cannot be traded right now.");
		if (at$1(c, 173) !== PLATFORM || at$1(c, 141) !== "6s1xP3hpbAfFoNtUNF8mfHsjr2Bd97JxFJRWLbL6aHuX") throw new Error("This coin was launched somewhere else.");
		root = {
			kind: "curve",
			mint: main,
			pool: curve,
			solVault: at$1(c, 301),
			coinVault: at$1(c, 269),
			sol: n$1(c, 45) + n$1(c, 61),
			coin: n$1(c, 37) - n$1(c, 53),
			left: n$1(c, 29) - n$1(c, 53),
			by: at$1(c, 333),
			fee: {
				sol: rate(CURVE, 27) + rate(PLATFORM, 104) + rate(PLATFORM, 720),
				in: 0
			}
		};
	}
	const has = {};
	if (wallet) for (const m of [WSOL, ...mints]) {
		const b = d(ataOf(wallet, m));
		if (b && b.length >= 165) has[m] = n$1(b, 64);
	}
	return {
		root,
		levels: levels.map((l, i) => {
			const r = readLevel(pools[i], d(pools[i]), l.mint, l.low);
			if (!r.open) throw new Error("This pool is closed right now.");
			return r;
		}),
		tables: levels.flatMap((l) => {
			const b = d(l.table);
			return b && b.length > 56 && b[0] === 1 ? [{
				at: l.table,
				list: Array.from({ length: b.length - 56 >> 5 }, (_, i) => at$1(b, 56 + i * 32))
			}] : [];
		}),
		has,
		sol: wallet ? got[keys.indexOf(wallet)]?.lamports ?? 0n : 0n
	};
}
const up = (a, b) => (a + b - 1n) / b;
const part = (v, f) => up(v * BigInt(f), M);
const Q = 1n << 64n;
function rootOut(r, v, buy) {
	if (buy) {
		const x = v - part(v, r.fee.sol + r.fee.in), out = x > 0n ? r.coin * x / (r.sol + x) : 0n;
		if (r.kind === "curve" && out > r.left) throw new Error("This is more than the launch curve still sells. Try less.");
		return out;
	}
	const x = v - part(v, r.fee.in), out = x > 0n ? r.sol * x / (r.coin + x) : 0n;
	return out - part(out, r.fee.sol);
}
function levelOut(l, v, buy) {
	const x = v - part(v, LEVEL_FEE), L = l.liquidity, p = l.root;
	if (x <= 0n || !L) return 0n;
	if (buy) {
		const q = p + x * Q / L;
		return L * Q * (q - p) / q / p;
	}
	return L * (p - up(L * Q * p, L * Q + x * p)) / Q;
}
const priceOf = (r) => r.levels.reduce((p, l) => p * (Number(l.root) / 2 ** 64) ** 2, Number(r.root.sol) / Number(r.root.coin) / 1e3);
function quote(r, amount, buy) {
	const steps = [], go = (v) => {
		steps.push(v);
		return v;
	};
	let v = amount;
	if (buy) {
		v = go(rootOut(r.root, v, true));
		for (const l of r.levels) v = go(levelOut(l, v, true));
	} else {
		for (const l of [...r.levels].reverse()) v = go(levelOut(l, v, false));
		v = go(rootOut(r.root, v, false));
	}
	const rf = (r.root.fee.sol + r.root.fee.in) / 1e4, fees = [{
		mint: r.root.mint,
		percent: rf
	}, ...r.levels.map((l) => ({
		mint: l.mint,
		percent: LEVEL_FEE / 1e4
	}))], keep = fees.reduce((k, f) => k * (1 - f.percent / 100), 1), p = priceOf(r), sol = Number(buy ? amount : v) / 1e9, coin = Number(buy ? v : amount) / 1e6, best = buy ? sol * keep / p : coin * p * keep;
	return {
		out: v,
		steps,
		fee: (1 - keep) * 100,
		fees,
		impact: best > 0 ? Math.max(0, (1 - (buy ? coin : sol) / best) * 100) : 0
	};
}
const least = (v, slip) => v * BigInt(Math.round((100 - slip) * 1e3)) / 100000n;
const wayOf = (r) => [
	WSOL,
	r.root.mint,
	...r.levels.map((l) => l.mint)
];
function hopKeys(l, w, buy) {
	const [from, to] = buy ? [l.parent, l.mint] : [l.mint, l.parent];
	return [
		[CLMM],
		[ataOf(w, to), "w"],
		[from],
		[to],
		["A1BBtTYJd4i3xU8D6Tc2FzU6ZN4oXZWXKZnCxwbHXr8x"],
		[l.pool, "w"],
		[buy ? l.vault1 : l.vault0, "w"],
		[buy ? l.vault0 : l.vault1, "w"],
		[l.seenAt, "w"],
		[MEMO],
		...arraysFor(l, !buy).map((a) => [a, "w"])
	];
}
const routed = (w, from, to, hops, amount, min) => ({
	program: ROUTER,
	keys: [
		[TOKEN],
		[TOKEN22],
		[ATA],
		[SYSTEM],
		[w, "ws"],
		[ataOf(w, from), "w"],
		[ataOf(w, to), "w"],
		...hops.flat()
	],
	data: join(Uint8Array.of(0), num(8, amount, min))
});
function rootKeys(r, w, buy) {
	const [from, to] = buy ? [WSOL, r.mint] : [r.mint, WSOL], v = buy ? [r.solVault, r.coinVault] : [r.coinVault, r.solVault];
	return [
		[CPMM],
		[ataOf(w, to), "w"],
		[from],
		[to],
		[pdaOf(CPMM, "vault_and_lp_mint_auth_seed")],
		[NORMAL],
		[r.pool, "w"],
		[v[0], "w"],
		[v[1], "w"],
		[r.seenAt, "w"]
	];
}
const curveStep = (r, w, buy, a, b) => ({
	program: LAB,
	keys: [
		[w, "ws"],
		[pdaOf(LAB, "vault_auth_seed")],
		[CURVE],
		[PLATFORM],
		[r.pool, "w"],
		[ataOf(w, r.mint), "w"],
		[ataOf(w, WSOL), "w"],
		[r.coinVault, "w"],
		[r.solVault, "w"],
		[r.mint],
		[WSOL],
		[TOKEN],
		[TOKEN],
		[pdaOf(LAB, "__event_authority")],
		[LAB],
		[SYSTEM],
		[pdaOf(LAB, "platform_fee_vault_seed", key32(PLATFORM), key32(WSOL)), "w"],
		[pdaOf(LAB, "creator_fee_vault_seed", key32(r.by), key32(WSOL)), "w"]
	],
	data: join(Uint8Array.from(buy ? [
		24,
		211,
		116,
		40,
		105,
		3,
		153,
		56
	] : [
		149,
		39,
		222,
		155,
		211,
		124,
		152,
		26
	]), num(8, a, b, 0n))
});
function tradeSteps(t, q = quote(t.route, t.amount, t.buy)) {
	const { wallet: w, route, amount, buy } = t, { root, levels } = route, way = wayOf(route), out = way[way.length - 1], min = least(q.out, t.slip), fresh = (m) => !(m in route.has), sol = ataOf(w, WSOL), hops = levels.map((l) => hopKeys(l, w, buy)), between = way.slice(1, -1).filter(fresh);
	let ixs;
	if (min <= 0n) throw new Error("This amount is too small.");
	if (root.kind === "pool") ixs = buy ? [routed(w, WSOL, out, [rootKeys(root, w, true), ...hops], amount, min)] : [routed(w, out, WSOL, [...hops.reverse(), rootKeys(root, w, false)], amount, min)];
	else {
		const coins = least(q.steps[buy ? 0 : levels.length - 1] ?? amount, levels.length ? t.slip / 2 : 0);
		if (buy) ixs = [curveStep(root, w, true, levels.length ? coins : least(q.out, t.slip), amount), ...levels.length ? [routed(w, root.mint, out, hops, coins, min)] : []];
		else ixs = [...levels.length ? [routed(w, out, root.mint, hops.reverse(), amount, coins)] : [], curveStep(root, w, false, levels.length ? coins : amount, min)];
	}
	const shut = between.filter((m) => buy || root.kind === "pool" || m !== root.mint), all = !buy && amount === route.has[out] ? [out] : [];
	return [
		...budget(t.units ?? 15e4 + 13e4 * way.length),
		makeAta(w, w, WSOL),
		...buy ? [sendSol(w, sol, amount), syncSol(sol)] : [],
		...way.slice(1).filter(fresh).map((m) => makeAta(w, w, m)),
		...ixs,
		...[...shut, ...all].map((m) => closeAccount(ataOf(w, m), w)),
		closeAccount(sol, w)
	];
}
// src/lib/pair-check.ts
const at = (d, i) => b58(d.subarray(i, i + 32));
const n = (d, i, bytes = 8) => {
	let v = 0n;
	for (let k = bytes - 1; k >= 0; k--) v = v << 8n | BigInt(d[i + k]);
	return v;
};
const i32 = (d, i) => Number(BigInt.asIntN(32, n(d, i, 4)));
const positionOf = (nft) => pdaOf(CLMM, "position", key32(nft));
const lockOf = (key) => pdaOf(LOCK, "locked_position", key32(key));
async function checkLaunch(ask, c) {
	if (!isFirst(c.mint, c.parent)) return { why: "The pool is not the one of this coin and its pair." };
	const p = pairPool(c.mint, c.parent);
	if (!(c.nfts.length === 3 && c.keys.length === 3 && c.owners.length === 3)) return { why: "The three shares are missing." };
	const got = await ask([
		c.mint,
		p.pool,
		...c.nfts.map(positionOf),
		...c.keys.map(lockOf),
		...c.nfts.map((x) => ataOf(KEEPER, x, TOKEN22)),
		...c.keys.map((x, i) => ataOf(c.owners[i], x))
	]), [mint, pool] = got, places = got.slice(2, 5), locks = got.slice(5, 8), kept = got.slice(8, 11), rights = got.slice(11, 14);
	if (!mint) return {
		why: "Solana does not show the coin yet.",
		wait: true
	};
	const m = mint.data;
	if (mint.owner !== "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" || m.length !== 82 || m[44] !== 6 || m[45] !== 1 || n(m, 36) !== SUPPLY) return { why: "The coin does not have the supply it has to have." };
	if (n(m, 0, 4) || n(m, 46, 4)) return { why: "Somebody could still make more of this coin or freeze it." };
	if (!pool) return {
		why: "The coin has no pool with its pair yet.",
		wait: true
	};
	if (pool.owner !== "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK" || at(pool.data, 9) !== "A1BBtTYJd4i3xU8D6Tc2FzU6ZN4oXZWXKZnCxwbHXr8x" || at(pool.data, 73) !== c.mint || at(pool.data, 105) !== c.parent) return { why: "The pool is not the one of this coin and its pair." };
	if (c.low % 120 || Math.abs(c.low) > 38e4) return { why: "The starting price is not right." };
	const s = startAt(startPrice({ low: c.low }));
	if (s.low !== c.low) return { why: "The starting price is not right." };
	for (let i = 0; i < 3; i++) {
		const q = places[i], l = locks[i], k = kept[i], r = rights[i];
		if (!q) return { why: "The supply is not in the pool." };
		const d = q.data;
		if (q.owner !== "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK" || at(d, 9) !== c.nfts[i] || at(d, 41) !== p.pool || i32(d, 73) !== s.low || i32(d, 77) !== s.high || n(d, 81, 16) !== liquidityFor(s, SUPPLY * SHARES[i] / 100n)) return { why: "The supply is not in the pool the way it has to be." };
		if (!l || !k) return {
			why: "The pool is not locked yet.",
			wait: true
		};
		if (l.owner !== "LockrWmn6K5twhz3y9w1dQERbmgSaRkfnTeTKbpofwE" || at(l.data, 41) !== p.pool || at(l.data, 73) !== positionOf(c.nfts[i]) || at(l.data, 137) !== c.keys[i]) return { why: "The pool is not locked." };
		if (at(k.data, 0) !== c.nfts[i] || at(k.data, 32) !== "kN1kEznaF5Xbd8LYuqtEFcxzWSBk5Fv6ygX6SqEGJVy" || n(k.data, 64) !== 1n) return { why: "The pool is not locked." };
		if (!r || at(r.data, 0) !== c.keys[i] || n(r.data, 64) !== 1n) return { why: "The fees do not go to the right people." };
	}
	return { why: "" };
}
function collectSteps(c, owner, nft, key) {
	const p = pairPool(c.mint, c.parent), to = [ataOf(owner, c.mint), ataOf(owner, c.parent)];
	return [
		...budget(4e5),
		makeAta(owner, owner, c.mint),
		makeAta(owner, owner, c.parent),
		{
			program: LOCK,
			keys: [
				[KEEPER],
				[owner, "ws"],
				[ataOf(owner, key)],
				[lockOf(key)],
				[CLMM],
				[ataOf(KEEPER, nft, TOKEN22), "w"],
				[positionOf(nft), "w"],
				[p.pool, "w"],
				[CLMM, "w"],
				[p.vault0, "w"],
				[p.vault1, "w"],
				[arrayOf(p.pool, arrayStart(c.low)), "w"],
				[arrayOf(p.pool, arrayStart(443520)), "w"],
				[to[0], "w"],
				[to[1], "w"],
				[TOKEN],
				[TOKEN22],
				[MEMO],
				[c.mint],
				[c.parent]
			],
			data: Uint8Array.of(16, 72, 250, 198, 14, 162, 212, 19)
		}
	];
}
// src/lib/pair-send.ts
const sigOfTx = (raw) => b58(parse(fromB64(raw)).sigs[0]);
async function pushLaunch(ask, txs, until, o = {}) {
	const groups = txs.length === 1 ? [[0]] : [
		[0, 1],
		[2],
		[3]
	], sigs = txs.map(sigOfTx), end = groups.length - 1, nap = (ms) => new Promise((r) => setTimeout(r, ms)), pause = o.pause ?? 600;
	let shown = -1, late = 0, sentAt = 0;
	for (let i = 0; i < 400 && (o.go?.() ?? true); i++) {
		try {
			const st = (await ask("getSignatureStatuses", [sigs, { searchTransactionHistory: i % 8 === 0 || late > 0 }])).value, ok = st.map((s) => !!s && !s.err && s.confirmationStatus !== "processed"), at = groups.findIndex((g) => g.some((k) => !ok[k]));
			if (at < 0) return {
				state: "locked",
				why: ""
			};
			if (at !== shown) {
				shown = at;
				late = 0;
				sentAt = 0;
				o.onStep?.(at);
			}
			const stop = (why) => ({
				state: at === end ? "open" : "failed",
				why
			});
			if (groups[at].some((k) => st[k]?.err && st[k]?.confirmationStatus !== "processed")) return stop(at === end ? "Solana did not take the lock." : "Solana did not take the launch.");
			const open = groups[at].filter((k) => !st[k]);
			if (open.length && i % 3 === 2 && await ask("getBlockHeight", [{ commitment: "confirmed" }]) > until + 5) {
				if (++late > 2) return stop(at === end ? "The lock came too late." : "The launch took too long.");
			} else if (!late && Date.now() - sentAt > 1500) {
				sentAt = Date.now();
				await Promise.all(open.map((k) => ask("sendTransaction", [txs[k], {
					encoding: "base64",
					skipPreflight: true,
					maxRetries: 0
				}]).catch(() => null)));
			}
		} catch {
			await nap(pause * 2);
		}
		await nap(pause);
	}
	return {
		state: "later",
		why: "Solana does not answer clearly yet."
	};
}
export { ARRAY, ATA, BUDGET, CLMM, CPMM, KEEPER, LOCK, META, MOST, MOST_LEVELS, ONE_PERCENT, RENT, ROUTER, SHARES, SPACING, SUPPLY, SYSTEM, TABLES, TOKEN22, TOP, arrayOf, arrayStart, arraysFor, ataOf, budget, checkLaunch, closeAccount, collectSteps, compile, isFirst, launchSteps, least, liquidityFor, loadRoute, lockOf, lockSteps, makeAta, num, pairPool, parse, pdaOf, positionOf, priceOf, pushLaunch, quote, readLevel, rootAt, sendSol, sigOfTx, startAt, startPrice, syncSol, tableAt, tableOf, tradeSteps, wayOf, withAll };
