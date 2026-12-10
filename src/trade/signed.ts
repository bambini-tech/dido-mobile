/* What a Solana wallet app hands back, checked before DiDo's trade code sees
 * it: the same checks for every wallet the app reaches (Mobile Wallet Adapter
 * in ./mwa.ts, Phantom and Solflare's own links in ./deeplink.ts).
 *
 * A signed transaction must have as many signatures as the one sent, one of
 * them the connected key's over the message it carries, and that message
 * must be exactly the one DiDo's transaction check read. One exception,
 * decided for DiDo on 2026-12-09 (dido 0.103.1, a sale of QI refused because
 * Phantom adds Lighthouse assertions to what it signs): the same message with
 * nothing but the wallet's own guards added, as DiDo's own test for it
 * decides (VERIFY.guardedOnly, extracted unchanged and handed in when the
 * trade modules start; until then no change is taken). DiDo's trade code
 * checks the same again (flow.js `sign`), and DiDo's backend checks it with
 * the lookup tables read from chain and simulates it before anything is sent.
 * A message signature must verify against the connected key. Read without a
 * Solana library. */
import nacl from 'tweetnacl';

const fail = (message: string) => new Error(message);

function shortvec(b: Uint8Array, at: number): [number, number] {
  let len = 0, size = 0;
  for (;;) {
    if (at + size >= b.length) throw fail('Not a transaction');
    const x = b[at + size];
    len |= (x & 0x7f) << (7 * size);
    size++;
    if (!(x & 0x80)) break;
    if (size > 3) throw fail('Not a transaction');
  }
  return [len, size];
}

/** A wire transaction's signatures and the message they sign. */
export function txParts(tx: Uint8Array): { sigs: Uint8Array[]; message: Uint8Array } {
  const [n, size] = shortvec(tx, 0);
  const start = size + n * 64;
  if (n < 1 || start >= tx.length) throw fail('Not a transaction');
  const sigs: Uint8Array[] = [];
  for (let i = 0; i < n; i++) sigs.push(tx.subarray(size + i * 64, size + (i + 1) * 64));
  return { sigs, message: tx.subarray(start) };
}

type GuardCheck = (quoted: Uint8Array, signed: Uint8Array, taker: string) => boolean;
let guardsOnly: GuardCheck | null = null;
/** DiDo's own test for a change that is nothing but the wallet's guards (trade/index.ts hands in VERIFY.guardedOnly). */
export function setGuardCheck(fn: GuardCheck | null) { guardsOnly = typeof fn === 'function' ? fn : null; }

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The wallet's signed transaction: signed by the connected key, carrying the message checked (or only the wallet's guards added). */
export function checkSignedTx(sent: Uint8Array, signed: Uint8Array, publicKey: Uint8Array, taker: string, wallet: string): Uint8Array {
  if (!(signed instanceof Uint8Array) || !signed.length) throw fail(`${wallet} returned no signed transaction. Nothing was sent.`);
  const asked = txParts(sent);
  let got: { sigs: Uint8Array[]; message: Uint8Array };
  try { got = txParts(signed); } catch { throw fail(`${wallet} returned something that is not a transaction. Nothing was sent.`); }
  if (got.sigs.length !== asked.sigs.length) throw fail(`${wallet} changed the transaction. Nothing was sent.`);
  if (!got.sigs.some(s => nacl.sign.detached.verify(got.message, s, publicKey))) throw fail(`${wallet} did not sign with the connected account. Nothing was sent.`);
  if (!same(got.message, asked.message)) {
    let guards = false;
    try { guards = !!guardsOnly && guardsOnly(sent, signed, taker) === true; } catch { guards = false; }
    if (!guards) throw fail(`${wallet} changed the transaction. Nothing was sent.`);
  }
  return signed;
}

/** A message signature, refused unless it is the connected key's. */
export function checkSignature(message: Uint8Array, signature: Uint8Array, publicKey: Uint8Array, wallet: string): Uint8Array {
  if (!(signature instanceof Uint8Array) || signature.length !== 64 || !nacl.sign.detached.verify(message, signature, publicKey)) {
    throw fail(`${wallet} returned a signature that does not match the connected account`);
  }
  return signature;
}
