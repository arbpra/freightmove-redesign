import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { Seo } from '../../../core/seo/seo.service';
import { Icon } from '../../../shared/icon';
import { Ripple } from '../../../shared/ripple.directive';
import { FreightJob } from '../../shipper/jobs/job.models';
import { JobService } from '../../shipper/jobs/job.service';

/**
 * Where the landing-page form ends: the load is live, and here is what
 * happens next.
 *
 * Its own page rather than the dashboard, so a successful post has a distinct
 * URL that ad platforms and analytics can count as the conversion, and so a
 * first-time shipper is told what to expect before being shown a dashboard.
 */
@Component({
  selector: 'fm-load-published',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Ripple],
  template: `
    <section class="wrap">
      <div class="card">
        <span class="badge"><fm-icon name="check" size="34" [strokeWidth]="3" /></span>

        <h1>Your freight job is live</h1>
        <p class="lede">
          Transport providers can now see your listing and send you enquiries. We’ll email you as
          they arrive.
        </p>

        @if (job(); as job) {
          <div class="job">
            <strong>{{ job.title }}</strong>
            <span>
              <fm-icon name="route" size="14" />
              {{ job.pickup_location }} → {{ job.delivery_location }}
            </span>
          </div>
        }

        @if (failedPhotos() > 0) {
          <p class="warn">
            {{ failedPhotos() === 1 ? 'One photo' : failedPhotos() + ' photos' }} didn’t upload. You can
            add them from your load’s edit page.
          </p>
        }

        <h2>What happens next</h2>
        <ol class="next">
          <li><span>1</span>Carriers on your route review your load and send enquiries or quotes.</li>
          <li><span>2</span>Compare them in your dashboard and message carriers with questions.</li>
          <li><span>3</span>Accept the one that suits you — there’s no obligation to book.</li>
        </ol>

        <div class="actions">
          @if (job(); as job) {
            <a class="fm-btn fm-btn--lg" [routerLink]="['/shipper/jobs', job.id, 'quotes']" fmRipple>
              View enquiries
              <fm-icon name="arrow-right" size="16" [strokeWidth]="2.2" />
            </a>
          }
          <a class="fm-btn fm-btn--lg fm-btn--ghost" routerLink="/shipper/jobs" fmRipple>My loads</a>
        </div>

        <a class="again" routerLink="/post-a-load">Post another load</a>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
      background:
        radial-gradient(50rem 24rem at 50% 0%, rgb(225 29 38 / 6%), transparent 70%),
        var(--fm-paper-alt);
    }

    .wrap {
      display: grid;
      place-items: center;
      min-height: calc(100dvh - var(--fm-header-h) - 10rem);
      padding: var(--fm-section-y) var(--fm-gutter);
    }

    .card {
      width: 100%;
      max-width: 36rem;
      padding: clamp(1.75rem, 1rem + 3vw, 3rem);
      border-radius: var(--fm-radius-xl);
      background: var(--fm-paper);
      box-shadow: var(--fm-ring), var(--fm-shadow-lg);
      text-align: center;
    }

    .badge {
      display: inline-grid;
      place-items: center;
      width: 4.5rem;
      height: 4.5rem;
      border-radius: 50%;
      background: #22c55e;
      color: #fff;
      box-shadow: 0 0 0 0.5rem rgb(34 197 94 / 14%);
      animation: pop 600ms var(--fm-ease-spring);
    }

    @keyframes pop {
      from {
        transform: scale(0.6);
        opacity: 0;
      }
    }

    h1 {
      margin: 1.25rem 0 0.5rem;
      color: var(--fm-navy);
      font-size: var(--fm-display-sm);
      font-weight: 800;
      letter-spacing: var(--fm-track-tight);
    }

    .lede {
      margin: 0 auto;
      max-width: 28rem;
      color: var(--fm-ink-soft);
    }

    .job {
      display: grid;
      gap: 0.2rem;
      margin: 1.5rem 0 0;
      padding: 0.9rem 1rem;
      border-radius: var(--fm-radius);
      background: var(--fm-paper-alt);
      text-align: left;

      strong {
        color: var(--fm-navy);
      }

      span {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        color: var(--fm-ink-soft);
        font-size: var(--fm-text-sm);
      }
    }

    .warn {
      margin: 1rem 0 0;
      padding: 0.6rem 0.8rem;
      border-radius: var(--fm-radius-sm);
      background: rgb(234 179 8 / 12%);
      color: #854d0e;
      font-size: var(--fm-text-sm);
    }

    h2 {
      margin: 1.75rem 0 0.75rem;
      color: var(--fm-navy);
      font-size: var(--fm-text-lg);
      font-weight: 800;
      text-align: left;
    }

    .next {
      display: grid;
      gap: 0.6rem;
      margin: 0;
      padding: 0;
      list-style: none;
      text-align: left;

      li {
        display: flex;
        gap: 0.75rem;
        align-items: flex-start;
        color: var(--fm-ink-soft);
        line-height: 1.5;
      }

      span {
        display: grid;
        flex: none;
        place-items: center;
        width: 1.6rem;
        height: 1.6rem;
        border-radius: 50%;
        background: var(--fm-red);
        color: #fff;
        font-size: var(--fm-text-xs);
        font-weight: 700;
      }
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.75rem;
      margin-top: 2rem;

      .fm-btn {
        flex: 1 1 12rem;
      }
    }

    .again {
      display: inline-block;
      margin-top: 1.25rem;
      font-size: var(--fm-text-sm);
      font-weight: 600;
    }
  `,
})
export class LoadPublished {
  protected readonly job = signal<FreightJob | null>(null);
  protected readonly failedPhotos = signal(0);

  constructor() {
    inject(Seo).apply({
      title: 'Your freight job is live | FreightMove',
      description: 'Your load has been published to FreightMove.',
      path: '/post-a-load/published',
      noIndex: true,
    });

    const state = inject(Router).getCurrentNavigation()?.extras.state as
      | { failedPhotos?: number }
      | undefined;
    this.failedPhotos.set(state?.failedPhotos ?? 0);

    const id = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('id'));

    if (id) {
      inject(JobService)
        .get(id)
        .subscribe({
          next: (job) => this.job.set(job),
          // The page still makes sense without the details; nothing to show.
          error: (_: HttpErrorResponse) => undefined,
        });
    }
  }
}
