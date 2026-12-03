import { Injectable } from '@angular/core';

/**
 * What the landing-page form keeps between visits.
 *
 * Freight details and the non-secret contact fields only. The password is
 * never written to storage, and photos cannot be: a File does not survive a
 * reload, so they are held in memory and the form says so.
 */
export interface ListingDraft {
  step: 1 | 2 | 3;
  freight: {
    category_id: number | null;
    pickup_location: string;
    delivery_location: string;
    pickup_date: string;
  };
  details: {
    title: string;
    description: string;
    quantity: string;
    weight_kg: number | null;
    length_mm: number | null;
    width_mm: number | null;
    height_mm: number | null;
    handling: string[];
  };
  contact: {
    name: string;
    company_name: string;
    email: string;
    phone: string;
  };
  /** Set by a category card, for loads the category list has no word for. */
  truck_type_ids: number[];
  savedAt: number;
}

const KEY = 'freightmove.listing-draft';

/** A month: long enough to come back to, short enough not to haunt someone. */
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The landing-page listing, saved in this browser as it is typed.
 *
 * Someone who fills in their freight and then balks at creating an account
 * should find it all still there when they return, rather than starting over —
 * that abandonment is the exact drop-off the page exists to reduce.
 */
@Injectable({ providedIn: 'root' })
export class ListingDraftStore {
  read(): ListingDraft | null {
    try {
      const raw = localStorage.getItem(KEY);

      if (!raw) {
        return null;
      }

      const draft = JSON.parse(raw) as ListingDraft;

      if (!draft?.freight || Date.now() - (draft.savedAt ?? 0) > MAX_AGE_MS) {
        this.clear();
        return null;
      }

      return draft;
    } catch {
      this.clear();
      return null;
    }
  }

  write(draft: Omit<ListingDraft, 'savedAt'>): void {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...draft, savedAt: Date.now() }));
    } catch {
      // Private mode or a full quota: the form still works, it just forgets.
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing to do.
    }
  }
}
