/* DiDo's tokens (dido/src/dido.css :root and [data-theme="dark"]): ink on
 * paper, emphasis by opacity. The only hues are DiDo's documented
 * exceptions: the candle / PnL mint and coral. */
import { useColorScheme } from 'react-native';

export type Theme = {
  dark: boolean;
  bg: string; ink: string; mute: string; faint: string; hair: string; line: string;
  card: string; dot: string; contrastBg: string; contrastInk: string;
  up: string; dn: string;
  mono: string; sans: string;
};

const mono = 'monospace';
const sans = 'sans-serif';

export const light: Theme = {
  dark: false,
  bg: '#fbfbfa', ink: '#0a0a0a', mute: 'rgba(10,10,10,0.45)', faint: 'rgba(10,10,10,0.22)',
  hair: 'rgba(10,10,10,0.10)', line: 'rgba(10,10,10,0.08)', card: '#ffffff', dot: 'rgba(10,10,10,0.05)',
  contrastBg: '#0a0a0a', contrastInk: '#ffffff', up: '#2e9b72', dn: '#cf5a5d', mono, sans,
};

export const dark: Theme = {
  dark: true,
  bg: '#0c0d10', ink: '#ededec', mute: 'rgba(237,237,236,0.52)', faint: 'rgba(237,237,236,0.28)',
  hair: 'rgba(237,237,236,0.14)', line: 'rgba(237,237,236,0.11)', card: '#17181c', dot: 'rgba(237,237,236,0.06)',
  contrastBg: '#ededec', contrastInk: '#0c0d10', up: '#5cc29a', dn: '#e57a7c', mono, sans,
};

export function useTheme(): Theme {
  return useColorScheme() === 'light' ? light : dark;
}

/** An ink colour at an opacity (1 / .55 / .3 / .14 are the brand's steps). */
export function inkA(t: Theme, a: number) {
  return t.dark ? `rgba(237,237,236,${a})` : `rgba(10,10,10,${a})`;
}
