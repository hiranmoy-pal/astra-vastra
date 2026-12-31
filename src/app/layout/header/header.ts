import { CommonModule, isPlatformBrowser, isPlatformServer } from '@angular/common';
import { Component, OnDestroy, OnInit, PLATFORM_ID, inject, ChangeDetectorRef, ElementRef, HostListener, ViewChild } from '@angular/core';
import { Theme } from '../../core/services/theme/theme';
import { ActivatedRoute, Router, RouterLink, RouterModule } from '@angular/router';
import { Storage } from '../../core/services/storage/storage';
import { Http } from '../../core/services/api/http';
import { Toast } from '../../core/services/toast/toast';
import { Alert } from '../../core/services/alert/alert';
import { Subject, Subscription, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { FormsModule } from '@angular/forms';

export interface SearchSuggestion {
  label: string;
  query: string;
  type: string;
  categoryId: number | null;
  gender: string | null;
  brand: string | null;
  colour: string | null;
  maxPrice: number | null;
}

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterModule, FormsModule],
  templateUrl: './header.html',
  styleUrl: './header.scss',
})
export class Header implements OnInit, OnDestroy {
  @ViewChild('searchWrapper') searchWrapper!: ElementRef<HTMLElement>;

  menu: string | null = null;
  isProfileOpen: boolean = false;
  userData: any = null;
  isAuthChecked: boolean = false;
  menuData: any[] = [];
  searchQuery: string = '';

  // Autocomplete state
  suggestions: SearchSuggestion[] = [];
  suggestionGroupTitle: string = '';
  showSuggestions: boolean = false;
  isSearchingSuggestions: boolean = false;
  activeSuggestionIndex: number = -1;

  private searchInput$ = new Subject<string>();
  private searchSub!: Subscription;
  private profileUpdateSub!: Subscription;
  private paramsSub!: Subscription;
  private authStateSub!: Subscription;
  private platformId = inject(PLATFORM_ID);
  private cdr = inject(ChangeDetectorRef);

  constructor(
    public themeService: Theme,
    private storage: Storage,
    private http: Http,
    private router: Router,
    private toast: Toast,
    private alertService: Alert,
    private route: ActivatedRoute,
  ) { }

  ngOnInit() {
    this.getMenu();

    this.paramsSub = this.route.params.subscribe((params) => {
      if (params['searchQuery']) {
        this.searchQuery = this.formatSearchFromUrl(params['searchQuery']);
      }
    });

    // Autocomplete stream: triggers for every character typed when length > 2
    this.searchSub = this.searchInput$.pipe(
      debounceTime(180),
      distinctUntilChanged(),
      switchMap((term: string) => {
        if (term.length <= 2) {
          this.suggestions = [];
          this.showSuggestions = false;
          this.isSearchingSuggestions = false;
          this.cdr.detectChanges();
          return of(null);
        }
        this.isSearchingSuggestions = true;
        this.cdr.detectChanges();
        return this.http.getSearchSuggestions(term).pipe(
          catchError((err) => {
            console.error('Autocomplete API failed:', err);
            return of(null);
          })
        );
      })
    ).subscribe((res: any) => {
      this.isSearchingSuggestions = false;
      if (res?.status && Array.isArray(res.suggestions) && res.suggestions.length > 0) {
        this.suggestionGroupTitle = res.groupTitle || '';
        this.suggestions = res.suggestions;
        this.showSuggestions = true;
        this.activeSuggestionIndex = -1;
      } else {
        this.suggestions = [];
        this.showSuggestions = false;
      }
      this.cdr.detectChanges();
    });

    if (isPlatformBrowser(this.platformId)) {
      this.isAuthChecked = false;

      this.storage.get('accessToken').then(token => {
        setTimeout(() => {
          if (token) {
            this.getUserProfile();
          } else {
            this.userData = null;
            this.isAuthChecked = true;
            this.cdr.detectChanges();
          }
        });
      });

      this.profileUpdateSub = this.http.profileUpdate$.subscribe(() => {
        this.getUserProfile();
      });

      this.authStateSub = this.http.authStateChange$.subscribe((isLoggedIn) => {
        if (isLoggedIn) {
          this.getUserProfile();
        } else {
          this.userData = null;
          this.isAuthChecked = true;
          this.cdr.detectChanges();
        }
      });
    } else if (isPlatformServer(this.platformId)) {
      this.isAuthChecked = true;
    }
  }

  ngOnDestroy() {
    if (this.profileUpdateSub) this.profileUpdateSub.unsubscribe();
    if (this.authStateSub) this.authStateSub.unsubscribe();
    if (this.paramsSub) this.paramsSub.unsubscribe();
    if (this.searchSub) this.searchSub.unsubscribe();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (this.searchWrapper && !this.searchWrapper.nativeElement.contains(event.target as Node)) {
      this.showSuggestions = false;
    }
  }

  onSearchInput(value: string) {
    const trimmed = (value || '').trim();
    if (trimmed.length <= 2) {
      this.suggestions = [];
      this.showSuggestions = false;
      this.activeSuggestionIndex = -1;
    }
    this.searchInput$.next(trimmed);
  }

  onSearchFocus() {
    if (this.searchQuery.trim().length > 2 && this.suggestions.length > 0) {
      this.showSuggestions = true;
    }
  }

  onSearchKeydown(event: KeyboardEvent) {
    if (!this.showSuggestions || this.suggestions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeSuggestionIndex = (this.activeSuggestionIndex + 1) % this.suggestions.length;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeSuggestionIndex =
        (this.activeSuggestionIndex - 1 + this.suggestions.length) % this.suggestions.length;
    } else if (event.key === 'Enter' && this.activeSuggestionIndex >= 0) {
      event.preventDefault();
      this.selectSuggestion(this.suggestions[this.activeSuggestionIndex]);
    } else if (event.key === 'Escape') {
      this.showSuggestions = false;
      this.activeSuggestionIndex = -1;
    }
  }

  clearSearchInput() {
    this.searchQuery = '';
    this.suggestions = [];
    this.showSuggestions = false;
    this.activeSuggestionIndex = -1;
  }

  private formatSearchForUrl(query: string): string {
    return query
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private formatSearchFromUrl(slug: string): string {
    return slug ? decodeURIComponent(slug).replace(/-/g, ' ').trim() : '';
  }

  private encodeFilterValue(value: string): string {
    return value ? value.trim().replace(/ /g, '-') : '';
  }

  onSearch() {
    const urlSlug = this.formatSearchForUrl(this.searchQuery);
    if (!urlSlug) return;

    this.showSuggestions = false;
    this.clearMenu();

    if (isPlatformBrowser(this.platformId)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    this.router.navigate(['/search', urlSlug], {
      queryParams: {}
    });
  }

  selectSuggestion(item: SearchSuggestion, event?: MouseEvent) {
    if (event) event.preventDefault();

    const searchTerm = (item.query || item.label || '').trim();
    const urlSlug = this.formatSearchForUrl(searchTerm);
    if (!urlSlug) return;

    this.searchQuery = searchTerm;
    this.showSuggestions = false;
    this.activeSuggestionIndex = -1;
    this.clearMenu();

    if (isPlatformBrowser(this.platformId)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    const queryParams: any = {};
    if (item.gender) queryParams.gender = this.encodeFilterValue(item.gender);
    if (item.brand) queryParams.brands = this.encodeFilterValue(item.brand);
    if (item.colour) queryParams.colors = this.encodeFilterValue(item.colour);
    if (item.maxPrice !== null && item.maxPrice !== undefined) {
      queryParams.maxPrice = item.maxPrice;
    }

    this.router.navigate(['/search', urlSlug], { queryParams });
  }

  getMenu() {
    this.http.getMenu().subscribe({
      next: (res: any) => {
        if (res.status && res.data) {
          this.menuData = res.data;
          this.cdr.detectChanges();
        }
      },
      error: (err) => console.error('Failed to load menu', err)
    });
  }

  getUserProfile() {
    this.http.getUserProfile().subscribe({
      next: (res: any) => {
        setTimeout(() => {
          if (res.status && res.data) {
            this.userData = res.data;
          } else {
            this.userData = null;
          }
          this.isAuthChecked = true;
          this.cdr.detectChanges();
        });
      },
      error: (err) => {
        setTimeout(() => {
          console.error('Failed to fetch profile', err);
          this.userData = null;
          this.isAuthChecked = true;
          this.cdr.detectChanges();
        });
      }
    });
  }

  async onLogoutClick() {
    const isConfirmed = await this.alertService.show({
      title: 'Confirm Logout',
      message: 'Are you sure you want to log out of your account?',
      confirmText: 'Logout',
      cancelText: 'Cancel',
      isDanger: true
    });
    if (!isConfirmed) {
      return;
    }
    this.http.logoutUserProfile().subscribe({
      next: async () => {
        await this.clearSession();
      },
      error: async () => {
        await this.clearSession();
      }
    });
  }

  async clearSession() {
    this.http.clearProfileCache();
    this.http.authStateChange$.next(false);
    await this.storage.remove('accessToken');
    await this.storage.remove('refreshToken');
    this.userData = null;
    this.isProfileOpen = false;
    this.toast.show('Logged out successfully', 'success');
  }

  setMenu(menu: string) {
    if (isPlatformBrowser(this.platformId) && window.innerWidth > 1024) {
      this.menu = menu;
    }
  }

  onNavMouseLeave() {
    if (isPlatformBrowser(this.platformId) && window.innerWidth > 1024) {
      this.menu = null;
    }
  }

  clearMenu() {
    this.menu = null;
  }

  toggleProfile() {
    this.isProfileOpen = !this.isProfileOpen;
  }

  openProfile() {
    this.isProfileOpen = true;
  }

  closeProfile() {
    this.isProfileOpen = false;
  }

  handleMobileNav(event: Event, path: string) {
    if (isPlatformBrowser(this.platformId)) {
      if (window.innerWidth <= 1024) {
        if (this.menu === path) {
          this.menu = null;
        } else {
          this.menu = path;
        }
      }
    }
  }
}