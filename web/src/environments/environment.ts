/**
 * Production build.
 *
 * The API is called on the site's own origin, `/api/v1`, which
 * public_html/.htaccess hands to api-gateway.php to boot the Laravel app.
 * It used to be called on api.freightmove.au, cross-origin — and HostPapa's
 * Imunify360 bot check answered the browser's CORS preflight with its
 * challenge page, so no login could succeed. Same origin has no preflight,
 * and works from www and the bare domain alike. See web/public/api-gateway.php.
 *
 * Authentication is bearer-token, not cookie, so there is no SameSite or
 * stateful-domain configuration to get wrong.
 */
export const environment = {
  production: true,
  apiUrl: '/api/v1',
  /** Public origin, used to build canonical and Open Graph URLs. */
  siteUrl: 'https://www.freightmove.au',
};
