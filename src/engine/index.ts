/* The DigitalDon analysis engine and DiDo's GeckoTerminal pair parser,
 * generated from the monorepo by tools/sync-engine.mjs (see CLAUDE.md).
 * Nothing in the app re-implements either: import them from here. */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const DD: any = require('./engine.generated.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const GT: { gtPairFromPool: Function; gtPairsFromPayload: (payload: any, chainKey: string, network: string, token?: string) => any[] } = require('./gtpairs.generated.js');

// eslint-disable-next-line @typescript-eslint/no-require-imports
const META: { engine_version: string; commit: string; dido_version: string } = require('./meta.generated.json');

export { DD, GT, META };

/** A candle frame as the engine reads it: parallel arrays, times in ms. */
export type Frame = { t: number[]; o: number[]; h: number[]; l: number[]; c: number[]; v: number[] };
