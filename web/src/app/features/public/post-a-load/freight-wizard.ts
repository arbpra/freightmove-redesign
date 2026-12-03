import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable, catchError, concatMap, debounceTime, from, last, map, of, switchMap } from 'rxjs';

import { Analytics } from '../../../core/analytics/analytics.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ClientConfigService } from '../../../core/config/client-config.service';
import { describeError, fieldErrors } from '../../../core/http/describe-error';
import { Icon } from '../../../shared/icon';
import { PlaceField } from '../../../shared/place-field';
import { Ripple } from '../../../shared/ripple.directive';
import { FreightJob, JobDraft, TaxonomyTerm } from '../../shipper/jobs/job.models';
import { JobService } from '../../shipper/jobs/job.service';
import { ListingDraft, ListingDraftStore } from './listing-draft';

type Step = 1 | 2 | 3;

/** How a category card on the page names the freight it stands for. */
export interface FreightPreset {
  /** Matched case-insensitively against the start of a category name. */
  category?: string;
  /** Matched against truck types, for freight the categories do not name. */
  truckType?: string;
}

interface PendingPhoto {
  file: File;
  preview: string;
}

/**
 * Post a load without an account, in three steps.
 *
 *   1. What and where — the four fields that fit in the hero.
 *   2. The freight itself.
 *   3. Who you are — create an account or sign in — and publish.
 *
 * The account is asked for last, after someone has already invested in the
 * listing, and the listing is published the moment the account exists: there
 * is no dashboard detour to find a Publish button.
 *
 * Everything but the password and photos is saved to this browser as it is
 * typed (see ListingDraftStore), so a visitor who leaves at the account step
 * comes back to their listing rather than an empty form.
 *
 * This is deliberately a wizard, unlike the signed-in job form, which is one
 * page. Here the first screen has to fit beside the hero copy, and the account
 * step is a different kind of question that is worth its own screen.
 */
@Component({
  selector: 'fm-freight-wizard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Icon, PlaceField, Ripple],
  templateUrl: './freight-wizard.html',
  styleUrl: './freight-wizard.scss',
})
export class FreightWizard {
  protected readonly auth = inject(AuthService);
  private readonly jobs = inject(JobService);
  private readonly router = inject(Router);
  private readonly analytics = inject(Analytics);
  private readonly drafts = inject(ListingDraftStore);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly config = inject(ClientConfigService);

  protected readonly taxonomy = toSignal(this.jobs.taxonomy$, { initialValue: null });

  protected readonly step = signal<Step>(1);
  protected readonly mode = signal<'register' | 'login'>('register');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly problems = signal<string[]>([]);
  protected readonly showPassword = signal(false);
  protected readonly photos = signal<PendingPhoto[]>([]);

  /** True when the form opened with a listing saved from an earlier visit. */
  protected readonly restored = signal(false);

  protected readonly maxPhotos = 6;
  protected readonly photoAccept = 'image/jpeg,image/png,image/webp';

  /** Today, as a date input wants it, so a pickup cannot be in the past. */
  protected readonly today = new Date().toLocaleDateString('en-CA');

  protected readonly handlingOptions = [
    'Forklift at pickup',
    'Forklift at delivery',
    'Tailgate needed',
    'Oversize / permits',
    'Fragile',
    'Crane needed',
  ];

  /** Set by a category card while the taxonomy is still loading. */
  private readonly pendingPreset = signal<FreightPreset | null>(null);

  /** Truck types a card asked for; there is no visible field for them. */
  private truckTypeIds: number[] = [];

  protected readonly freight = this.fb.group({
    category_id: [null as number | null, [Validators.required]],
    pickup_location: ['', [Validators.required, Validators.maxLength(255)]],
    delivery_location: ['', [Validators.required, Validators.maxLength(255)]],
    pickup_date: [''],
  });

  protected readonly details = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(120)]],
    description: ['', [Validators.maxLength(4000)]],
    quantity: ['', [Validators.maxLength(50)]],
    weight_kg: [null as number | null, [Validators.min(1), Validators.max(100000)]],
    length_mm: [null as number | null, [Validators.min(1), Validators.max(30000)]],
    width_mm: [null as number | null, [Validators.min(1), Validators.max(30000)]],
    height_mm: [null as number | null, [Validators.min(1), Validators.max(30000)]],
    handling: [[] as string[]],
  });

  protected readonly account = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(255)]],
    company_name: ['', [Validators.maxLength(255)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    phone: ['', [Validators.required, Validators.maxLength(32), Validators.pattern(/^[0-9+()\s-]{8,}$/)]],
    // Mirrors Password::defaults() on the API in production: ten characters,
    // mixed-case letters and a number. Checked here so a weak password is
    // caught before the account request rather than after it.
    password: [
      '',
      [Validators.required, Validators.minLength(10), Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/)],
    ],
  });

  protected readonly login = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  /** Signed in as someone who can post right now, with no account step. */
  protected readonly signedInShipper = computed(
    () => this.auth.isAuthenticated() && this.auth.role() === 'shipper',
  );

  /** Signed in, but as a role that cannot post a load from here. */
  protected readonly signedInOther = computed(
    () => this.auth.isAuthenticated() && this.auth.role() !== 'shipper',
  );

  protected readonly categoryName = computed(() => {
    this.formTick();
    const id = this.freight.controls.category_id.value;
    return this.taxonomy()?.categories.find((c) => c.id === id)?.name ?? null;
  });

  /** A compact read-back of steps 1 and 2, shown on the step after them. */
  protected readonly summary = computed(() => {
    this.formTick();
    const f = this.freight.getRawValue();
    const d = this.details.getRawValue();

    const size = [
      d.quantity || null,
      d.weight_kg ? `${d.weight_kg.toLocaleString()} kg` : null,
    ].filter(Boolean);

    return {
      lane: f.pickup_location && f.delivery_location ? `${f.pickup_location} → ${f.delivery_location}` : '',
      date: f.pickup_date
        ? new Date(`${f.pickup_date}T00:00`).toLocaleDateString('en-AU', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })
        : 'Flexible',
      title: d.title,
      size: size.join(' · '),
    };
  });

  /** Bumped on every form change so the computeds above re-read the forms. */
  private readonly formTick = signal(0);

  constructor() {
    void this.config.load();
    this.restore();

    const destroyRef = inject(DestroyRef);

    // The first keystroke anywhere is the "started" moment the funnel wants.
    const typed: Observable<unknown>[] = [this.freight.valueChanges, this.details.valueChanges];
    for (const changes of typed) {
      changes.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
        this.formTick.update((n) => n + 1);
        this.analytics.once('freight_form_started');
      });
    }

    // Saved as it is typed, not on Continue: the visit most worth keeping is
    // the one that ends with a closed tab rather than a click.
    for (const changes of [...typed, this.account.valueChanges as Observable<unknown>]) {
      changes
        .pipe(debounceTime(400), takeUntilDestroyed(destroyRef))
        .subscribe(() => this.persist());
    }

    effect(() => {
      const preset = this.pendingPreset();
      const taxonomy = this.taxonomy();

      if (preset && taxonomy) {
        this.applyPreset(preset, taxonomy.categories, taxonomy.truck_types);
        this.pendingPreset.set(null);
      }
    });

    destroyRef.onDestroy(() => this.photos().forEach((p) => URL.revokeObjectURL(p.preview)));
  }

  // -- Called by the page ---------------------------------------------------

  /** Picks the freight type for a category card and returns to step 1. */
  preset(preset: FreightPreset): void {
    if (this.step() !== 1 && !this.freight.controls.category_id.value) {
      this.goTo(1);
    }

    this.pendingPreset.set(preset);
  }

  /** Puts the cursor in the first empty field of the current step. */
  focusFirst(): void {
    setTimeout(() => {
      const root = this.host.nativeElement;
      const fields = Array.from(
        root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.step-body input, .step-body select'),
      ).filter((el) => el.type !== 'checkbox' && el.type !== 'file');
      const target = fields.find((el) => !el.value) ?? fields[0];
      target?.focus({ preventScroll: true });
    }, 450);
  }

  // -- Stepping -------------------------------------------------------------

  protected next(): void {
    this.error.set(null);
    this.problems.set([]);

    if (this.step() === 1) {
      if (this.freight.invalid) {
        this.freight.markAllAsTouched();
        this.revealFirstProblem();
        return;
      }

      this.analytics.once('freight_form_started');
      this.goTo(2);
      return;
    }

    if (this.step() === 2) {
      if (this.details.invalid) {
        this.details.markAllAsTouched();
        this.revealFirstProblem();
        return;
      }

      this.analytics.once('freight_details_completed', { category: this.categoryName() });
      this.goTo(3);
    }
  }

  protected back(): void {
    this.error.set(null);
    this.problems.set([]);
    this.goTo(this.step() === 3 ? 2 : 1);
  }

  /** Clicking an earlier step on the progress bar returns to it. */
  protected jump(target: Step): void {
    if (target < this.step()) {
      this.goTo(target);
    }
  }

  private goTo(step: Step): void {
    this.step.set(step);
    this.persist();

    // Move focus to the new step's heading so a screen reader announces it,
    // and bring the card's top into view on a phone, where Continue sits far
    // below where the next step begins.
    setTimeout(() => {
      const heading = this.host.nativeElement.querySelector<HTMLElement>('.step-title');
      heading?.focus({ preventScroll: true });

      const top = this.host.nativeElement.getBoundingClientRect().top;
      if (top < 0) {
        this.host.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  protected startOver(): void {
    this.drafts.clear();
    this.freight.reset();
    this.details.reset();
    this.account.reset();
    this.truckTypeIds = [];
    this.photos().forEach((p) => URL.revokeObjectURL(p.preview));
    this.photos.set([]);
    this.restored.set(false);
    this.goTo(1);
  }

  protected dismissRestored(): void {
    this.restored.set(false);
  }

  // -- Step 2 helpers -------------------------------------------------------

  protected toggleHandling(option: string): void {
    const control = this.details.controls.handling;
    const current = control.value;
    control.setValue(current.includes(option) ? current.filter((o) => o !== option) : [...current, option]);
  }

  protected onPhotosChosen(event: Event): void {
    const input = event.target as HTMLInputElement;
    const chosen = Array.from(input.files ?? []);
    const maxKb = this.config.config().load_max_image_kb;
    const fits = chosen.filter((file) => file.size <= maxKb * 1024);
    const room = this.maxPhotos - this.photos().length;

    if (fits.length < chosen.length) {
      this.error.set(`Photos must be under ${Math.round(maxKb / 1024)}MB each — larger ones were skipped.`);
    } else if (fits.length > room) {
      this.error.set(`You can attach up to ${this.maxPhotos} photos.`);
    } else {
      this.error.set(null);
    }

    this.photos.update((current) => [
      ...current,
      ...fits.slice(0, room).map((file) => ({ file, preview: URL.createObjectURL(file) })),
    ]);

    input.value = '';
  }

  protected removePhoto(index: number): void {
    this.photos.update((current) => {
      URL.revokeObjectURL(current[index].preview);
      return current.filter((_, i) => i !== index);
    });
  }

  // -- Step 3 ---------------------------------------------------------------

  protected setMode(mode: 'register' | 'login'): void {
    this.mode.set(mode);
    this.error.set(null);
    this.problems.set([]);

    // Carry the address across, so switching tabs never means typing it twice.
    if (mode === 'login' && !this.login.controls.email.value) {
      this.login.controls.email.setValue(this.account.controls.email.value);
    }
  }

  protected onAccountFocus(): void {
    this.analytics.once('registration_started');
  }

  protected togglePassword(): void {
    this.showPassword.update((shown) => !shown);
  }

  protected signOut(): void {
    this.auth.logout();
  }

  /** The final button: create the account or sign in if needed, then publish. */
  protected submit(): void {
    this.error.set(null);
    this.problems.set([]);

    // Both earlier steps are checked again: a restored draft can arrive at
    // step 3 with something that no longer passes.
    if (this.freight.invalid) {
      this.freight.markAllAsTouched();
      this.goTo(1);
      return;
    }

    if (this.details.invalid) {
      this.details.markAllAsTouched();
      this.goTo(2);
      return;
    }

    if (this.signedInShipper()) {
      this.publish();
      return;
    }

    if (this.mode() === 'register') {
      this.createAccountThenPublish();
    } else {
      this.signInThenPublish();
    }
  }

  private createAccountThenPublish(): void {
    if (this.account.invalid) {
      this.account.markAllAsTouched();
      this.revealFirstProblem();
      return;
    }

    const a = this.account.getRawValue();
    this.busy.set(true);
    this.analytics.once('registration_started');

    this.auth
      .register({
        role: 'shipper',
        name: a.name.trim(),
        email: a.email.trim(),
        password: a.password,
        password_confirmation: a.password,
        phone: a.phone.trim(),
        company_name: a.company_name.trim() || undefined,
      })
      .subscribe({
        next: () => {
          this.analytics.track('registration_completed');
          this.publish();
        },
        error: (response: HttpErrorResponse) => this.fail(response, 'We could not create your account.'),
      });
  }

  private signInThenPublish(): void {
    if (this.login.invalid) {
      this.login.markAllAsTouched();
      this.revealFirstProblem();
      return;
    }

    this.busy.set(true);

    this.auth.login(this.login.getRawValue()).subscribe({
      next: () => {
        if (this.auth.role() !== 'shipper') {
          // Signed in, but as a carrier: say so rather than failing at the API.
          this.busy.set(false);
          return;
        }

        this.publish();
      },
      error: (response: HttpErrorResponse) => this.fail(response, 'Those details did not match an account.'),
    });
  }

  /** Creates the load as live, attaches any photos, and moves on. */
  private publish(): void {
    this.busy.set(true);
    const photos = this.photos();

    this.jobs
      .create(this.payload())
      .pipe(
        switchMap((response) => this.attachPhotos(response.data, photos)),
      )
      .subscribe({
        next: ({ job, failedPhotos }) => {
          this.analytics.track('freight_job_published', { category: this.categoryName() });
          this.drafts.clear();
          photos.forEach((p) => URL.revokeObjectURL(p.preview));

          void this.router.navigate(['/post-a-load/published'], {
            queryParams: { id: job.id },
            state: { failedPhotos },
          });
        },
        error: (response: HttpErrorResponse) => this.fail(response, 'Your account is ready, but the load did not publish.'),
      });
  }

  /**
   * Uploads photos one at a time once the load exists. A photo that fails is
   * counted, not fatal: the load is already live, and losing it over a
   * picture would be the worse outcome.
   */
  private attachPhotos(
    job: FreightJob,
    photos: PendingPhoto[],
  ): Observable<{ job: FreightJob; failedPhotos: number }> {
    if (photos.length === 0) {
      return of({ job, failedPhotos: 0 });
    }

    let failed = 0;

    return from(photos).pipe(
      concatMap((photo) =>
        this.jobs.addImage(job.id, photo.file).pipe(
          catchError(() => {
            failed++;
            return of(null);
          }),
        ),
      ),
      last(),
      map(() => ({ job, failedPhotos: failed })),
    );
  }

  private payload(): JobDraft {
    const f = this.freight.getRawValue();
    const d = this.details.getRawValue();

    const description = [
      d.description.trim(),
      d.handling.length ? `Special handling: ${d.handling.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      title: d.title.trim(),
      description: description || null,
      pickup_location: f.pickup_location.trim(),
      delivery_location: f.delivery_location.trim(),
      pickup_date: f.pickup_date || null,
      availability: f.pickup_date ? 'available_from' : null,
      category_ids: f.category_id ? [f.category_id] : [],
      truck_type_ids: this.truckTypeIds,
      quantity: d.quantity.trim() || null,
      weight_kg: d.weight_kg || null,
      length_mm: d.length_mm || null,
      width_mm: d.width_mm || null,
      height_mm: d.height_mm || null,
      status: 'published',
    };
  }

  private fail(response: HttpErrorResponse, fallback: string): void {
    this.busy.set(false);
    this.error.set(describeError(response, fallback));
    this.problems.set(fieldErrors(response));
  }

  // -- Draft ----------------------------------------------------------------

  private persist(): void {
    const a = this.account.getRawValue();

    this.drafts.write({
      step: this.step(),
      freight: this.freight.getRawValue(),
      details: this.details.getRawValue(),
      contact: { name: a.name, company_name: a.company_name, email: a.email, phone: a.phone },
      truck_type_ids: this.truckTypeIds,
    });
  }

  private restore(): void {
    const draft: ListingDraft | null = this.drafts.read();

    if (!draft) {
      return;
    }

    this.freight.patchValue(draft.freight, { emitEvent: false });
    this.details.patchValue(draft.details, { emitEvent: false });
    this.account.patchValue(draft.contact, { emitEvent: false });
    this.truckTypeIds = draft.truck_type_ids ?? [];

    const hasContent = !!(draft.freight.pickup_location || draft.freight.category_id || draft.details.title);

    if (hasContent) {
      this.restored.set(true);
      // Never past a step that no longer validates.
      const step: Step =
        draft.step >= 2 && this.freight.valid ? (draft.step === 3 && this.details.valid ? 3 : 2) : 1;
      this.step.set(step);
    }
  }

  // -- Presets --------------------------------------------------------------

  private applyPreset(preset: FreightPreset, categories: TaxonomyTerm[], truckTypes: TaxonomyTerm[]): void {
    const find = (terms: TaxonomyTerm[], prefix?: string) =>
      prefix ? terms.find((t) => t.name.toLowerCase().startsWith(prefix.toLowerCase())) : undefined;

    const category = find(categories, preset.category);
    const truck = find(truckTypes, preset.truckType);

    if (category) {
      this.freight.controls.category_id.setValue(category.id);
    }

    this.truckTypeIds = truck ? [truck.id] : [];
    this.persist();
  }

  // -- Template helpers -----------------------------------------------------

  protected bad(group: 'freight' | 'details' | 'account' | 'login', control: string): boolean {
    const field = (this[group].controls as Record<string, { invalid: boolean; touched: boolean }>)[control];
    return !!field && field.invalid && field.touched;
  }

  private revealFirstProblem(): void {
    setTimeout(() => {
      const broken = this.host.nativeElement.querySelector<HTMLElement>('.is-invalid');
      broken?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      broken?.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
    });
  }
}
