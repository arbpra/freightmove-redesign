import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { map } from 'rxjs';

import { environment } from '../../../environments/environment';

export interface MediaUrlRewrite {
  /** URL prefix as the API builds it, e.g. https://api.freightmove.au/storage/ */
  from: string;
  /** What to put in its place, e.g. /media.php?p= */
  to: string;
}

/**
 * Rewrites load photo URLs in API responses to the site's own media gateway.
 *
 * The API builds photo URLs from its APP_URL, the api subdomain, and on
 * HostPapa that host sits behind Imunify360's JavaScript bot check. An <img>
 * cannot run the check and carries no pass for that host, so every photo
 * rendered as a broken image. public_html/media.php serves the same files from
 * the site's own origin, where the visitor's browser already holds a pass.
 *
 * Done here, once, as responses arrive — rather than in each of the screens
 * that shows a photo — so a screen added later cannot forget it. Only string
 * values that start with the configured prefix change; everything else in the
 * response is passed through untouched. Off (null) outside production.
 */
export const mediaUrlInterceptor: HttpInterceptorFn = (request, next) => {
  const rewrite: MediaUrlRewrite | null = environment.mediaUrlRewrite;

  if (!rewrite) {
    return next(request);
  }

  return next(request).pipe(
    map((event) =>
      event instanceof HttpResponse && event.body && typeof event.body === 'object'
        ? event.clone({ body: rewriteMediaUrls(event.body, rewrite) })
        : event,
    ),
  );
};

/** Deep copy of `value` with every matching URL string rewritten. */
export function rewriteMediaUrls<T>(value: T, rewrite: MediaUrlRewrite): T {
  if (typeof value === 'string') {
    return (
      value.startsWith(rewrite.from) ? rewrite.to + value.slice(rewrite.from.length) : value
    ) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => rewriteMediaUrls(item, rewrite)) as T;
  }

  // Plain JSON objects only: leave Blobs, Dates and the like alone.
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(value)) {
      out[key] = rewriteMediaUrls(item, rewrite);
    }

    return out as T;
  }

  return value;
}
