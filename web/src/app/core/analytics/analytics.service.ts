import { Injectable } from '@angular/core';

/**
 * The shipper landing-page funnel, in the order a visitor moves through it.
 *
 * Fixed names rather than free strings so the six steps the ads are judged on
 * cannot drift apart between the page and the reports built on them.
 */
export type FunnelEvent =
  | 'lp_viewed'
  | 'freight_form_started'
  | 'freight_details_completed'
  | 'registration_started'
  | 'registration_completed'
  | 'freight_job_published';

interface TrackingWindow {
  dataLayer?: Record<string, unknown>[];
  fbq?: (...args: unknown[]) => void;
}

/**
 * Sends funnel events to whatever tag tooling is on the page.
 *
 * Every event goes to `window.dataLayer`, which Google Tag Manager reads and
 * which is harmless when GTM is absent. The Meta pixel, if loaded, gets the
 * same event as a custom event, and the final publish is also reported as a
 * standard `Lead` so the ads can optimise on it.
 *
 * Nothing here loads a script or holds personal data: the parameters are the
 * freight category and step, never a name or an email address.
 */
@Injectable({ providedIn: 'root' })
export class Analytics {
  /** Events that should fire once per page visit, however often they recur. */
  private readonly sent = new Set<FunnelEvent>();

  track(event: FunnelEvent, params: Record<string, unknown> = {}): void {
    const w = window as unknown as TrackingWindow;

    w.dataLayer = w.dataLayer ?? [];
    w.dataLayer.push({ event, ...params });

    try {
      w.fbq?.('trackCustom', event, params);

      if (event === 'freight_job_published') {
        w.fbq?.('track', 'Lead', params);
      }
    } catch {
      // A broken third-party tag must never break posting a load.
    }
  }

  /** As `track`, but only the first time in this page visit. */
  once(event: FunnelEvent, params: Record<string, unknown> = {}): void {
    if (this.sent.has(event)) {
      return;
    }

    this.sent.add(event);
    this.track(event, params);
  }

  /** Lets a fresh visit to the landing page count its steps again. */
  reset(): void {
    this.sent.clear();
  }
}
