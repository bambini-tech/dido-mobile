/* DiDo's tokens (dido/src/dido.css [data-theme="dark"] and its glass block).
 * DiDo is dark only ("no theme switch"), and so is the app. Ink on paper,
 * emphasis by opacity (1 / .55 / .3 / .14). The only hues are DiDo's
 * documented exceptions: the mint and coral of candles, PnL and price
 * changes (tintOf), the token's own
 * colour in the water, the holder map's role tints, wallet logos. */

export type Theme = {
  dark: boolean;
  bg: string; ink: string; mute: string; faint: string; hair: string; line: string;
  card: string; dot: string; contrastBg: string; contrastInk: string;
  up: string; dn: string;
  /* glass: the pane over the water, its rim and its top edge */
  pane: string; paneSolid: string; band: string; glassLine: string; glassInner: string; glassRim: string;
  mono: string; sans: string;
};

export const theme: Theme = {
  dark: true,
  bg: '#0c0d10', ink: '#ededec', mute: 'rgba(237,237,236,0.52)', faint: 'rgba(237,237,236,0.28)',
  hair: 'rgba(237,237,236,0.14)', line: 'rgba(237,237,236,0.11)', card: '#17181c', dot: 'rgba(237,237,236,0.06)',
  contrastBg: '#ededec', contrastInk: '#0c0d10', up: '#5cc29a', dn: '#e57a7c',
  pane: 'rgba(30,32,37,0.56)', paneSolid: 'rgba(24,25,30,0.86)', band: 'rgba(22,24,29,0.72)',
  glassLine: 'rgba(255,255,255,0.16)', glassInner: 'rgba(255,255,255,0.32)', glassRim: 'rgba(0,0,0,0.35)',
  mono: 'monospace', sans: 'sans-serif',
};
/** The water's plain light (--water-rgb, --water-gain in DiDo's dark theme). */
export const WATER = { rgb: [223, 233, 255] as [number, number, number], gain: 160 };

export function useTheme(): Theme { return theme; }

/** The mint / coral of a figure that moves: PnL or a price change, %, as DiDo
 * tints them (.dd-pl, .dd-up / .dd-dn). One that rounds to 0.0 has no
 * direction and stays muted; none at all is faint. */
export function tintOf(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(+v)) return theme.faint;
  return Math.abs(+v) < 0.05 ? theme.mute : +v > 0 ? theme.up : theme.dn;
}

/** An ink colour at an opacity (1 / .55 / .3 / .14 are the brand's steps). */
export function inkA(_t: Theme, a: number) { return `rgba(237,237,236,${a})`; }
