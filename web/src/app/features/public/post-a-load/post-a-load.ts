import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Analytics } from '../../../core/analytics/analytics.service';
import { AuthService } from '../../../core/auth/auth.service';
import { Seo } from '../../../core/seo/seo.service';
import { PublicFooter } from '../../../layout/public-footer';
import { Icon } from '../../../shared/icon';
import { IconName } from '../../../shared/icons';
import { Reveal } from '../../../shared/reveal.directive';
import { Ripple } from '../../../shared/ripple.directive';
import { SectionHead } from '../../../shared/section-head';
import { Wordmark } from '../../../shared/wordmark';
import { Faq } from '../home/sections/faq';
import { FreightPreset, FreightWizard } from './freight-wizard';

interface Feature {
  icon: IconName;
  title: string;
  /** Words of the title shown in red, if any. */
  accent?: string;
  body: string;
}

interface Category {
  title: string;
  body: string;
  icon: IconName;
  image: string;
  preset: FreightPreset;
}

interface Step {
  title: string;
  body: string;
  icon: IconName;
  image: string;
}

/**
 * /post-a-load — the shipper landing page the paid ads point at.
 *
 * The posting form is the hero, so an ad click lands one tap from starting a
 * listing instead of on the homepage and two pages from it. Everything below
 * the fold exists to answer the doubts that stop someone finishing the form,
 * and every call to action leads back up to it rather than away.
 *
 * It has its own slim header rather than the site's: a campaign page should
 * not invite the visitor to wander off into the carrier half of the product.
 * The homepage stays as it is for organic and brand traffic.
 */
@Component({
  selector: 'fm-post-a-load',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Reveal, Ripple, SectionHead, Wordmark, Faq, PublicFooter, FreightWizard],
  templateUrl: './post-a-load.html',
  styleUrl: './post-a-load.scss',
})
export class PostALoad {
  private readonly document = inject(DOCUMENT);
  protected readonly auth = inject(AuthService);
  private readonly wizard = viewChild.required(FreightWizard);

  protected readonly menuOpen = signal(false);

  protected readonly heroPoints = [
    'Post your freight requirements for free.',
    'Receive and compare transport quotes.',
    'Choose a suitable transport provider.',
  ];

  protected readonly features: Feature[] = [
    {
      icon: 'clipboard',
      title: 'List Your Freight for',
      accent: 'Free',
      body: 'Create a freight listing and share your transportation requirements with potential transport providers without a shipper listing fee.',
    },
    {
      icon: 'truck',
      title: 'Connect with Transport Providers',
      body: 'Put your freight requirements in front of transport operators who may be interested in handling your load.',
    },
    {
      icon: 'scale',
      title: 'Compare Your Options',
      body: 'Review available enquiries and quotes from interested providers to help identify a suitable transport option.',
    },
    {
      icon: 'boxes',
      title: 'Multiple Freight Categories',
      body: 'From machinery and containers to general freight, agricultural loads, boats and livestock, list a wide range of freight requirements.',
    },
    {
      icon: 'inbox',
      title: 'Manage Your Freight Enquiries',
      body: 'Keep your freight jobs, enquiries and platform communications organised in one place.',
    },
    {
      icon: 'shield-check',
      title: 'Carrier Verification',
      body: 'FreightMove’s carrier verification process includes checks relating to ABN, insurance and credentials before carriers can make enquiries.',
    },
  ];

  /**
   * The presets name terms in the API's own vocabulary (FreightTaxonomySeeder).
   * Agricultural and livestock freight have no category of their own there, so
   * they borrow the closest one and, for livestock, the truck type that says it.
   */
  protected readonly categories: Category[] = [
    {
      title: 'Machinery & Equipment',
      body: 'Excavators, tractors, loaders, construction machinery and heavy equipment.',
      icon: 'excavator',
      image: '/machinery-transport.webp',
      preset: { category: 'Machinery (Mobile)' },
    },
    {
      title: 'Container Transport',
      body: 'Shipping containers and container transportation requirements.',
      icon: 'container',
      image: '/container-transport.webp',
      preset: { category: 'Shipping Containers' },
    },
    {
      title: 'General Freight',
      body: 'Pallets, packaged goods, commercial cargo and general freight.',
      icon: 'boxes',
      image: '/general-freight.webp',
      preset: { category: 'General Full Load' },
    },
    {
      title: 'Agricultural Freight',
      body: 'Hay, grain, agricultural supplies and farming-related freight.',
      icon: 'wheat',
      image: '/grain-hay-transport.webp',
      preset: { category: 'Bulk Products' },
    },
    {
      title: 'Boat Transport',
      body: 'Boats and marine equipment requiring specialised transportation.',
      icon: 'boat',
      image: '/boat-transport.webp',
      preset: { category: 'Boat' },
    },
    {
      title: 'Livestock Transport',
      body: 'Livestock transportation requirements for agricultural businesses.',
      icon: 'cow',
      image: '/livestock-transport.webp',
      preset: { category: 'General Full Load', truckType: 'Livestock' },
    },
  ];

  protected readonly steps: Step[] = [
    {
      title: 'Post Your Freight',
      body: 'Enter your freight details, pickup and delivery locations to publish your transport requirements.',
      icon: 'clipboard',
      image: '/how-post-your-freight.webp',
    },
    {
      title: 'Receive Quotes',
      body: 'Receive enquiries or quotes from interested transport providers through the FreightMove platform.',
      icon: 'inbox',
      image: '/how-receive-quotes.webp',
    },
    {
      title: 'Compare & Choose',
      body: 'Review the available transport options and choose a provider that best suits your requirements.',
      icon: 'scale',
      image: '/how-compare-choose.webp',
    },
    {
      title: 'Book & Confirm',
      body: 'Finalise the transportation arrangements directly with your selected transport provider.',
      icon: 'handshake',
      image: '/how-book-confirm.webp',
    },
    {
      title: 'Track & Deliver',
      body: 'Follow the delivery process through to completion, subject to the tracking functionality available on the platform.',
      icon: 'truck',
      image: '/how-track-deliver.webp',
    },
  ];

  constructor() {
    inject(Seo).apply({
      title: 'Post Your Freight Free | Find Transport Providers | FreightMove',
      description:
        'Post your freight requirements for free and connect with transport providers across Australia. Compare quotes for machinery, containers, general freight, boats and livestock.',
      path: '/post-a-load',
    });

    const analytics = inject(Analytics);
    analytics.reset();
    analytics.track('lp_viewed', {
      utm_source: new URLSearchParams(this.document.location.search).get('utm_source') ?? undefined,
    });
  }

  /** Every call to action on the page leads here. */
  protected startListing(): void {
    this.menuOpen.set(false);
    this.document.getElementById('start')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.wizard().focusFirst();
  }

  protected chooseCategory(category: Category): void {
    this.wizard().preset(category.preset);
    this.startListing();
  }

  protected scrollTo(id: string): void {
    this.menuOpen.set(false);
    this.document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }
}
