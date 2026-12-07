/* Links into the app before the router sees them. A wallet's answer
 * (`dido://w/<wallet>/<method>?...`, trade/deeplink.ts) belongs to the wallet
 * layer, which hears it on its own (Linking), and never becomes a screen:
 * the person stays where they were. Every other link goes to the router as
 * before. */
const ANSWER = /^(?:dido:\/\/|\/)?w\/(?:phantom|solflare)\//;

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (typeof path === 'string' && ANSWER.test(path)) {
    return initial ? '/' : '';   // opened by the answer alone (the app had been closed): the home
  }
  return path;
}
