/* Links into the app before the router sees them. A wallet's answer
 * (`dido://w/<wallet>/<method>?...`, trade/deeplink.ts) and a WalletConnect
 * wallet sending the person back (`dido://w/wc`, trade/wc.ts) belong to the
 * wallet layer, which hears them on its own (Linking), and never become a
 * screen: the person stays where they were. Every other link goes to the
 * router as before. */
const ANSWER = /^(?:dido:\/\/|\/)?w\/(?:phantom\/|solflare\/|wc(?:$|[/?#]))/;

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (typeof path === 'string' && ANSWER.test(path)) {
    return initial ? '/' : '';   // opened by the answer alone (the app had been closed): the home
  }
  return path;
}
