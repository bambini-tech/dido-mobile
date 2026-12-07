/* The phone the app runs on. DiDo Mobile is made for the Solana Seeker first
 * (its Seed Vault is the wallet, one tap away) and works on any Android
 * phone, where the wallet is Phantom or Solflare by their own app links, or
 * any other Solana wallet app through Mobile Wallet Adapter (the chooser,
 * ui/WalletChooser.tsx). The words and the order of the wallets follow the
 * phone; nothing else differs. */
import { Linking, Platform } from 'react-native';

const c: any = (Platform as any).constants || {};
const id = `${c.Brand || ''} ${c.Manufacturer || ''} ${c.Model || ''}`;

/** A Solana Mobile phone (Seeker, or the Saga before it): Seed Vault built in. */
export const IS_SEEKER = Platform.OS === 'android' && /seeker|saga|solana\s*mobile|solanamobile/i.test(id);

export const WALLET_WORDS = IS_SEEKER
  ? { connect: 'Connect Seed Vault', hint: 'Your Seeker\'s own wallet: Seed Vault, approved on the phone itself.' }
  : { connect: 'Connect wallet', hint: 'Pick your wallet app: you approve there and come straight back.' };

/** Solana wallet apps with Mobile Wallet Adapter, for a phone that has none. */
export const WALLET_APPS = [
  { name: 'Phantom', pkg: 'app.phantom' },
  { name: 'Solflare', pkg: 'com.solflare.mobile' },
] as const;
export function getWalletApp(pkg: string) {
  Linking.openURL(`market://details?id=${pkg}`).catch(() => Linking.openURL(`https://play.google.com/store/apps/details?id=${pkg}`).catch(() => {}));
}
/** The wallet layer's "no wallet app on this phone" (trade/mwa.ts, trade/deeplink.ts). */
export const isNoWallet = (e: any) => !!e && (e.code === 'no_wallet' || /no solana wallet app|not installed on this phone/i.test(String(e.message || '')));
