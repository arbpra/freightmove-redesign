import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { describeError } from '../../../core/http/describe-error';
import { Icon } from '../../../shared/icon';
import { AccountStatus, AdminService, AdminUser, Paged } from '../admin.service';

/**
 * Account oversight.
 *
 * Suspending is the only write. Role changes are deliberately not offered —
 * role is the privilege boundary the whole authorisation layer rests on, and an
 * "edit user" form with a role dropdown is how that gets crossed by accident.
 */
@Component({
  selector: 'fm-admin-users',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon],
  templateUrl: './admin-users.html',
  styleUrl: './admin-users.scss',
})
export class AdminUsers {
  protected readonly roles = [
    { value: '', label: 'Everyone' },
    { value: 'shipper', label: 'Shippers' },
    { value: 'carrier', label: 'Carriers' },
    { value: 'admin', label: 'Admins' },
  ];

  protected readonly page = signal<Paged<AdminUser> | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly busyId = signal<number | null>(null);

  protected readonly role = signal('');
  protected readonly status = signal('');
  protected readonly legacyOnly = signal(false);
  protected readonly search = signal('');

  /** The account awaiting confirmation before it is suspended. */
  protected readonly confirming = signal<AdminUser | null>(null);

  private readonly admin = inject(AdminService);
  private searchTimer?: ReturnType<typeof setTimeout>;
  private request?: Subscription;

  constructor() {
    this.load();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.searchTimer);
      this.request?.unsubscribe();
    });
  }

  protected load(page = 1): void {
    this.loading.set(true);
    this.error.set(null);

    // A slower earlier search must not land on top of a newer one.
    this.request?.unsubscribe();
    this.request = this.admin
      .users({
        role: this.role(),
        status: this.status(),
        search: this.search(),
        legacy: this.legacyOnly() ? '1' : '',
        page,
      })
      .subscribe({
        next: (result) => {
          this.page.set(result);
          this.loading.set(false);
        },
        error: (response: HttpErrorResponse) => {
          this.loading.set(false);
          this.error.set(describeError(response, 'Could not load accounts.'));
        },
      });
  }

  protected filter(): void {
    clearTimeout(this.searchTimer);
    this.load();
  }

  /**
   * Searches as you type, after a short pause.
   *
   * It used to wait for Enter, so a name typed on the Everyone tab filtered
   * nothing until a role tab was clicked — which looked like search only
   * worked for shippers and carriers.
   */
  protected searchChanged(term: string): void {
    this.search.set(term);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(), 300);
  }

  protected toggleLegacy(): void {
    this.legacyOnly.update((on) => !on);
    this.load();
  }

  /** Suspending signs someone out everywhere, so it asks first. */
  protected confirmSuspend(user: AdminUser): void {
    this.confirming.set(user);
  }

  protected cancelConfirm(): void {
    this.confirming.set(null);
  }

  protected setStatus(user: AdminUser, status: AccountStatus): void {
    this.busyId.set(user.id);
    this.error.set(null);
    this.notice.set(null);
    this.confirming.set(null);

    this.admin.setStatus(user.id, status).subscribe({
      next: (response) => {
        this.busyId.set(null);
        this.notice.set(response.message);
        this.load(this.page()?.meta.current_page ?? 1);
      },
      error: (response: HttpErrorResponse) => {
        this.busyId.set(null);
        this.error.set(describeError(response, 'Could not change that account.'));
      },
    });
  }

  protected joined(iso: string | null): string {
    return iso ? new Date(iso).toLocaleDateString('en-AU') : '';
  }
}
