// Made by tools/pair-kit.mjs out of src/lib/layer.ts. Do not change it here.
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
new TextEncoder();
new TextDecoder("utf-8", { fatal: true });
process.env.NEXT_PUBLIC_COIN_PLATFORM;
new TextEncoder();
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
// src/lib/layer.ts
const MAILBOX = "E588QtVUvresuXq2KoNEwAmoifCzYGpRBdHByN9KQMbi";
const ISM = "CaLiNiZpuWz9ddBqthAdX22QMRELEiw2pm1UQnsRnC91";
const LOCK = "C7a43nYF9atxgJhfqoP2vc95exJcEQhvJqYbtCNkDf8f";
const MINTER = "49UtqAFzuJ8bk2zgYjnGMaU3Z2xVs9n1eFY8Y4dKozyY";
const NOOP = "noopb9bkMVfRPU8AsbpTUg8AQkHtKwMYZiFUjNRtMmV";
const SYSTEM = "11111111111111111111111111111111";
const BUDGET = "ComputeBudget111111111111111111111111111111";
const RENT = "SysvarRent111111111111111111111111111111111";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN22 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const SOLANA_SIDE = 99e4;
const CHAIN_SIDE = 990001;
const PLACES = 6;
const UNIT = 10n ** 6n;
const programsOf = (side) => [
	MAILBOX,
	ISM,
	side === 99e4 ? LOCK : MINTER,
	NOOP
];
const routerOf = (side) => side === 99e4 ? LOCK : MINTER;
const other = (side) => side === 99e4 ? CHAIN_SIDE : SOLANA_SIDE;
const enc = new TextEncoder();
const cat = (...p) => {
	const l = p.map((x) => typeof x === "string" ? enc.encode(x) : Uint8Array.from(x)), o = new Uint8Array(l.reduce((n, x) => n + x.length, 0));
	let i = 0;
	for (const x of l) {
		o.set(x, i);
		i += x.length;
	}
	return o;
};
const key = (a) => {
	const b = unb58(a);
	if (b?.length !== 32) throw new Error("This is not an address.");
	return b;
};
const u32 = (n) => {
	const b = new Uint8Array(4);
	new DataView(b.buffer).setUint32(0, n, true);
	return b;
};
const u64 = (n) => {
	const b = new Uint8Array(8);
	new DataView(b.buffer).setBigUint64(0, BigInt(n), true);
	return b;
};
const vec = (b) => cat(u32(b.length), b);
const ONE = new Uint8Array(8).fill(1);
const seen = new Map();
function pda(program, ...seeds) {
	const s = cat(...seeds), k = program + b58(s) + seeds.length, old = seen.get(k);
	if (old) return old;
	for (let bump = 255; bump >= 0; bump--) {
		const a = sha256Bytes(s, Uint8Array.of(bump), key(program), enc.encode("ProgramDerivedAddress"));
		if (!onCurve(a)) {
			const t = b58(a);
			if (seen.size > 4e3) seen.clear();
			seen.set(k, t);
			return t;
		}
	}
	throw new Error("no address");
}
const holding = (owner, mint, program) => pda(ATA, key(owner), key(program), key(mint));
const once = (who, number, i = 1) => b58(sha256Bytes(enc.encode("fork one-time key"), who, u64(number), Uint8Array.of(i)));
const inbox = pda(MAILBOX, "hyperlane", "-", "inbox");
const outbox = pda(MAILBOX, "hyperlane", "-", "outbox");
const access = pda(ISM, "multisig_ism_message_id", "-", "access_control");
const domain = (d) => pda(ISM, "multisig_ism_message_id", "-", u32(d), "-", "domain_data");
const OUTBOX = outbox;
const tokenOf = (p) => pda(p, "hyperlane_message_recipient", "-", "handle", "-", "account_metas");
const payerOf = (p) => pda(p, "hyperlane_token", "-", "ata_payer");
const teller = (p) => pda(p, "hyperlane_dispatcher", "-", "dispatch_authority");
const VAULT = pda(LOCK, "hyperlane_token", "-", "escrow");
const COIN = pda(MINTER, "hyperlane_token", "-", "mint");
const sentOf = (one) => pda(MAILBOX, "hyperlane", "-", "dispatched_message", "-", key(one));
const doneOf = (id) => pda(MAILBOX, "hyperlane", "-", "processed_message", "-", id);
const r = (k) => ({ key: k });
const w = (k) => ({
	key: k,
	write: true
});
const s = (k) => ({
	key: k,
	signer: true,
	write: true
});
const short = (n) => {
	const o = [];
	for (; n > 127; n >>= 7) o.push(n & 127 | 128);
	o.push(n);
	return Uint8Array.from(o);
};
function write(payer, list, stamp) {
	const all = new Map([[payer, s(payer)]]);
	for (const i of list) for (const m of [...i.keys, r(i.program)]) {
		const a = all.get(m.key) ?? { key: m.key };
		all.set(m.key, {
			key: m.key,
			signer: a.signer || m.signer,
			write: a.write || m.write
		});
	}
	const rank = (m) => m.key === payer ? -1 : (m.signer ? 0 : 2) + (m.write ? 0 : 1), keys = [...all.values()].sort((a, b) => rank(a) - rank(b)), at = new Map(keys.map((m, i) => [m.key, i])), signers = keys.filter((m) => m.signer).length;
	const body = cat([
		signers,
		keys.filter((m) => m.signer && !m.write).length,
		keys.filter((m) => !m.signer && !m.write).length
	], short(keys.length), ...keys.map((m) => key(m.key)), stamp, short(list.length), ...list.map((i) => cat([at.get(i.program)], short(i.keys.length), i.keys.map((m) => at.get(m.key)), short(i.data.length), i.data)));
	const t = cat(short(signers), new Uint8Array(64 * signers), body);
	if (t.length > 1232) throw new Error("This transaction is too big.");
	return t;
}
function read(t) {
	try {
		let i = 0;
		const num = () => {
			let n = 0, k = 0, b;
			do {
				b = t[i++];
				if (b === void 0) throw 0;
				n |= (b & 127) << k;
				k += 7;
			} while (b & 128);
			return n;
		}, take = (n) => {
			if (i + n > t.length) throw 0;
			return t.subarray(i, i += n);
		};
		const n = num();
		take(64 * n);
		let v0 = false;
		if (t[i] & 128) {
			if (t[i] !== 128) return null;
			v0 = true;
			i++;
		}
		const [a, b, c] = take(3), keys = Array.from({ length: num() }, () => b58(take(32))), stamp = b58(take(32));
		const ixs = Array.from({ length: num() }, () => {
			const p = take(1)[0], l = [...take(num())], data = take(num()).slice();
			return {
				program: keys[p],
				keys: l.map((x) => keys[x]),
				data
			};
		});
		if (v0 && num()) return null;
		if (i !== t.length || a !== n || ixs.some((x) => !x.program || x.keys.includes(void 0))) return null;
		return {
			signers: keys.slice(0, a),
			stamp,
			ixs,
			keys: keys.map((k, x) => ({
				key: k,
				signer: x < a,
				write: x < a - b || x >= a && x < keys.length - c
			}))
		};
	} catch {
		return null;
	}
}
const ix = (program, keys, data) => ({
	program,
	keys,
	data
});
const units = (n) => ix(BUDGET, [], cat([2], u32(n)));
const pay = (from, to, lamports) => ix(SYSTEM, [s(from), w(to)], cat(u32(2), u64(lamports)));
const openHolding = (payer, owner, mint, program) => ix(ATA, [
	s(payer),
	w(holding(owner, mint, program)),
	r(owner),
	r(mint),
	r(SYSTEM),
	r(program)
], Uint8Array.of(1));
const newMint = (payer, mint) => [ix(SYSTEM, [s(payer), s(mint)], cat(u32(0), u64(1461600), u64(82), key(TOKEN))), ix(TOKEN, [w(mint)], cat([20, 6], key(payer), [0]))];
const mintTo = (mint, owner, by, amount) => ix(TOKEN, [
	w(mint),
	w(holding(owner, mint, TOKEN)),
	{
		key: by,
		signer: true
	}
], cat([7], u64(amount)));
const give = (from, to, mint, program, amount) => [openHolding(from, to, mint, program), ix(program, [
	w(holding(from, mint, program)),
	r(mint),
	w(holding(to, mint, program)),
	{
		key: from,
		signer: true
	}
], cat([12], u64(amount), [6]))];
const router = (side, mint) => side === 99e4 ? {
	p: LOCK,
	program: TOKEN,
	mint
} : {
	p: MINTER,
	program: TOKEN22,
	mint: COIN
};
function move(side, mint, who, to, amount, one) {
	const { p, program, mint: m } = router(side, mint), mine = holding(who, m, program), much = new Uint8Array(32);
	much.set(u64(amount));
	return ix(p, [
		r(SYSTEM),
		r(NOOP),
		r(tokenOf(p)),
		r(MAILBOX),
		w(outbox),
		r(teller(p)),
		s(who),
		{
			key: one,
			signer: true
		},
		w(sentOf(one)),
		r(program),
		w(m),
		w(mine),
		...side === 99e4 ? [w(VAULT)] : []
	], cat(ONE, [1], u32(other(side)), key(to), much));
}
function arrive(side, mint, by, m, meta, id) {
	const { p, program, mint: coin } = router(side, mint), to = b58(m.subarray(77, 109)), from = new DataView(m.buffer, m.byteOffset).getUint32(5);
	return [
		units(5e5),
		pay(by, payerOf(p), 5e6),
		ix(MAILBOX, [
			s(by),
			r(SYSTEM),
			w(inbox),
			r(pda(MAILBOX, "hyperlane", "-", "process_authority", "-", key(p))),
			w(doneOf(id)),
			r(tokenOf(p)),
			r(NOOP),
			r(ISM),
			r(domain(from)),
			r(p),
			r(SYSTEM),
			r(tokenOf(p)),
			r(to),
			r(program),
			r(ATA),
			w(coin),
			w(holding(to, coin, program)),
			w(payerOf(p)),
			...side === 99e4 ? [w(VAULT)] : []
		], cat([1], vec(meta), vec(m)))
	];
}
function setUp(side, by, mint, signers, need) {
	const { p, program, mint: coin } = router(side, mint), me = {
		key: by,
		signer: true
	};
	return [
		[
			units(5e5),
			ix(MAILBOX, [
				r(SYSTEM),
				s(by),
				w(inbox),
				w(outbox)
			], cat([0], u32(side), key(ISM), u64(0), u64(0), key(by))),
			ix(ISM, [
				s(by),
				w(access),
				r(SYSTEM)
			], cat(ONE, [0])),
			ix(ISM, [
				s(by),
				r(access),
				w(domain(other(side))),
				r(SYSTEM)
			], cat(ONE, [1], u32(other(side)), u32(signers.length), ...signers, [need]))
		],
		[
			units(5e5),
			ix(p, [
				r(SYSTEM),
				w(tokenOf(p)),
				w(teller(p)),
				s(by),
				...side === 99e4 ? [
					r(TOKEN),
					w(mint),
					r(RENT),
					w(VAULT),
					w(payerOf(p))
				] : [w(COIN), w(payerOf(p))]
			], cat(ONE, [0], key(MAILBOX), [0], [0], [6, 6])),
			...side === 99e4 ? [] : [ix(program, [w(coin)], cat([39, 0], new Uint8Array(32), key(coin))), ix(program, [w(coin)], cat([20, 6], key(coin), [0]))],
			ix(p, [
				r(SYSTEM),
				w(tokenOf(p)),
				s(by)
			], cat(ONE, [2], u32(other(side)), [1], key(routerOf(other(side)))))
		],
		[
			ix(MAILBOX, [w(outbox), me], Uint8Array.of(9, 0)),
			ix(ISM, [me, w(access)], cat(ONE, [3, 0])),
			ix(p, [w(tokenOf(p)), me], cat(ONE, [7, 0]))
		]
	];
}
const account = (b) => ({
	lamports: new DataView(b.buffer, b.byteOffset).getBigUint64(0, true),
	runs: b[8] === 1,
	owner: b58(b.subarray(9, 41)),
	data: b.subarray(41)
});
const big = (b, at) => new DataView(b.buffer, b.byteOffset).getBigUint64(at, true);
const amountOf = (a) => a && (a.owner === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" || a.owner === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb") && a.data.length >= 165 ? big(a.data, 64) : 0n;
const supplyOf = (a) => a && a.data.length >= 82 ? big(a.data, 36) : 0n;
function messageOf(a) {
	if (!a || a.owner !== "E588QtVUvresuXq2KoNEwAmoifCzYGpRBdHByN9KQMbi" || a.data.length < 130 || a.data[0] !== 1 || new TextDecoder().decode(a.data.subarray(1, 9)) !== "DISPATCH") return null;
	return parse(a.data.subarray(53));
}
function parse(b) {
	if (b.length < 141 || b[0] !== 3) return null;
	const v = new DataView(b.buffer, b.byteOffset), m = b.subarray(77);
	if (m.subarray(32, 56).some((x) => x)) return null;
	return {
		nonce: v.getUint32(1),
		from: v.getUint32(5),
		sender: b58(b.subarray(9, 41)),
		dest: v.getUint32(41),
		router: b58(b.subarray(45, 77)),
		to: b58(m.subarray(0, 32)),
		amount: v.getBigUint64(133),
		bytes: b
	};
}
const right = (m, side) => m.from === side && m.dest === other(side) && m.sender === routerOf(side) && m.router === routerOf(other(side)) && m.amount > 0n;
function told(t) {
	for (const i of read(t)?.ixs ?? []) {
		const v = new DataView(i.data.buffer, i.data.byteOffset, i.data.length);
		if ((i.program === "C7a43nYF9atxgJhfqoP2vc95exJcEQhvJqYbtCNkDf8f" || i.program === "49UtqAFzuJ8bk2zgYjnGMaU3Z2xVs9n1eFY8Y4dKozyY") && i.data.length === 77 && i.data[8] === 1) return {
			does: "move",
			amount: v.getBigUint64(45, true),
			to: b58(i.data.subarray(13, 45))
		};
		if (i.program === "E588QtVUvresuXq2KoNEwAmoifCzYGpRBdHByN9KQMbi" && i.data[0] === 1 && i.data.length > 9) {
			const m = parse(i.data.subarray(9 + v.getUint32(1, true)));
			if (m) return {
				does: "arrive",
				amount: m.amount,
				to: m.to
			};
		}
		if ((i.program === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" || i.program === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb") && i.data[0] === 12 && i.data.length === 10) return {
			does: "give",
			amount: v.getBigUint64(1, true),
			to: i.keys[2]
		};
		if (i.program === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" && i.data[0] === 7 && i.data.length === 9) return {
			does: "coins",
			amount: v.getBigUint64(1, true),
			to: i.keys[1]
		};
	}
	return null;
}
export { ATA, BUDGET, CHAIN_SIDE, COIN, ISM, LOCK, MAILBOX, MINTER, NOOP, OUTBOX, PLACES, RENT, SOLANA_SIDE, SYSTEM, TOKEN, TOKEN22, UNIT, VAULT, account, amountOf, arrive, doneOf, give, holding, key, messageOf, mintTo, move, newMint, once, openHolding, other, parse, pay, payerOf, pda, programsOf, read, right, routerOf, sentOf, setUp, supplyOf, tokenOf, told, units, write };
