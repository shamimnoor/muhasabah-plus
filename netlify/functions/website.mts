/* Developer website link with an automatic fallback.
 *
 * GET /go/website
 *
 * The "Website" links on /developer point here. The function checks whether the main site
 * (shamimnoor.dev) answers, and sends the visitor there. If it does not answer within a few
 * seconds, or fails with a DNS, TLS or server error, the visitor goes to the backup copy on
 * shamimnoor.netlify.app instead.
 *
 * The decision is cached on the CDN for a minute so most clicks redirect instantly.
 */
import type { Config } from '@netlify/functions';

export const PRIMARY = 'https://www.shamimnoor.dev/';
export const FALLBACK = 'https://shamimnoor.netlify.app/';
const TIMEOUT_MS = 2500;

export async function isUp(url: string, timeoutMs = TIMEOUT_MS): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'muhasabah-plus-link-check' },
    });
    res.body?.cancel().catch(() => {});
    return res.status < 500;
  } catch {
    return false;
  }
}

export default async () => {
  const target = (await isUp(PRIMARY)) ? PRIMARY : FALLBACK;
  return new Response(null, {
    status: 302,
    headers: {
      Location: target,
      'Cache-Control': 'no-store',
      'Netlify-CDN-Cache-Control': 'public, max-age=60, stale-while-revalidate=60',
    },
  });
};

export const config: Config = { path: '/go/website' };
