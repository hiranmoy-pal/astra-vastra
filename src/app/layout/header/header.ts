import { CommonModule, isPlatformBrowser, isPlatformServer } from '@angular/common';
import { Component, OnDestroy, OnInit, PLATFORM_ID, inject, ChangeDetectorRef } from '@angular/core';
import { Theme } from '../../core/services/theme/theme';
import { ActivatedRoute, Router, RouterLink, RouterModule } from '@angular/router';
import { Storage } from '../../core/services/storage/storage';
import { Http } from '../../core/services/api/http';
import { Toast } from '../../core/services/toast/toast';
import { Alert } from '../../core/services/alert/alert';
import { Subscription } from 'rxjs';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterModule, FormsModule],
  templateUrl: './header.html',
  styleUrl: './header.scss',
})
export class Header implements OnInit, OnDestroy {
  menu: string | null = null;
  isProfileOpen: boolean = false;
  userData: any = null;
  isAuthChecked: boolean = false;
  menuData: any[] = [];
  searchQuery: string = '';

  private profileUpdateSub!: Subscription;
  private queryParamsSub!: Subscription;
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

    this.route.params.subscribe((params) => {
      if (params['searchQuery']) {
        this.searchQuery = this.formatSearchFromUrl(params['searchQuery']);
      }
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
    if (this.queryParamsSub) this.queryParamsSub.unsubscribe();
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

  onSearch() {
    const urlSlug = this.formatSearchForUrl(this.searchQuery);
    if (!urlSlug) return;
    this.clearMenu();
    if (isPlatformBrowser(this.platformId)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    this.router.navigate(['/search', urlSlug]);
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