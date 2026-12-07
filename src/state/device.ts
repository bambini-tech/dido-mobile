/* The phone the app runs on. DiDo Mobile is made for the Solana Seeker first
 * (its Seed Vault is the wallet, one tap away) and works on any Android
 * phone, where the wallet is whichever Solana wallet app is installed
 * (Phantom, Solflare, ... through Mobile Wallet Adapter). The words and the
 * way to a wallet follow the phone; nothing else differs. */
import { Linking, Platform } from 'react-native';

const c: any = (Platform as any).constants || {};
const id = `${c.Brand || ''} ${c.Manufacturer || ''} ${c.Model || ''}`;

/** A Solana Mobile phone (Seeker, or the Saga before it): Seed Vault built in. */
export const IS_SEEKER = Platform.OS === 'android' && /seeker|saga|solana\s*mobile|solanamobile/i.test(id);

export const WALLET_WORDS = IS_SEEKER
  ? { connect: 'Connect Seed Vault', hint: 'Your Seeker\'s own wallet: Seed Vault, approved on the phone itself.' }
  : { connect: 'Connect wallet', hint: 'Phantom, Solflare or any Solana wallet app on this phone.' };

/** Solana wallet apps with Mobile Wallet Adapter, for a phone that has none. */
export const WALLET_APPS = [
  { name: 'Phantom', pkg: 'app.phantom' },
  { name: 'Solflare', pkg: 'com.solflare.mobile' },
] as const;
export function getWalletApp(pkg: string) {
  Linking.openURL(`market://details?id=${pkg}`).catch(() => Linking.openURL(`https://play.google.com/store/apps/details?id=${pkg}`).catch(() => {}));
}
/** The wallet layer's "no wallet app on this phone" (trade/mwa.ts). */
export const isNoWallet = (e: any) => !!e && (e.code === 'no_wallet' || /no solana wallet app/i.test(String(e.message || '')));
