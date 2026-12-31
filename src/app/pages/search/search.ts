import { AfterViewInit, ChangeDetectorRef, Component, CUSTOM_ELEMENTS_SCHEMA, inject, NgZone, OnDestroy, OnInit, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router, RouterLink, RouterModule } from '@angular/router';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { Header } from '../../layout/header/header';
import { Footer } from '../../layout/footer/footer';
import { ProfileMenu } from '../../layout/profile-menu/profile-menu';
import { CommonProductListLayout } from '../../layout/common-product-list-layout/common-product-list-layout';
import { Http } from '../../core/services/api/http';
import { Loading } from '../../core/services/loading/loading';
import { Storage } from '../../core/services/storage/storage';

@Component({
  selector: 'app-search',
  standalone: true,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  imports: [
    Header, Footer, CommonModule, RouterModule, RouterLink, ProfileMenu, FormsModule, ReactiveFormsModule, CommonProductListLayout
  ],
  templateUrl: './search.html',
  styleUrl: './search.scss',
})
export class Search implements OnInit, AfterViewInit, OnDestroy {

  searchQuery: string = '';
  searchTitle: string = 'Search Results';
  isLoading: boolean = true;

  limit: number = 12;
  offset: number = 0;
  currentPage: number = 1;
  totalCount: number = 0;

  hasMoreData: boolean = true;
  isFetchingMore: boolean = false;

  private lastQueryParamsString: string = '';

  breadcrumbs: any[] = [];
  categories: any[] = [];
  brands: any[] = [];
  genders: any[] = [];
  colors: any[] = [];
  sizes: any[] = [];
  ratings: any[] = [];
  discounts: any[] = [];
  products: any[] = [];
  activeFilters: any[] = [];

  minPrice = 0;
  maxPrice = 20000;
  selectedDiscount: any;
  currentSortValue: string = 'recommended';

  isAuthChecked: boolean = false;
  isLoggedIn: boolean = false;

  private paramsSub!: Subscription;
  private queryParamsSub!: Subscription;
  private authStateSub!: Subscription;

  private http = inject(Http);
  private cdr = inject(ChangeDetectorRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private loadingService = inject(Loading);
  private platformId = inject(PLATFORM_ID);
  private storage = inject(Storage);
  private zone = inject(NgZone);

  private encodeName(name: string): string { return name ? name.replace(/ /g, '-') : ''; }
  private decodeName(name: string): string { return name ? name.replace(/-/g, ' ') : ''; }

  private formatSearchFromUrl(slug: string): string {
    return slug ? decodeURIComponent(slug).replace(/-/g, ' ').trim() : '';
  }

  private scrollToTop(): void {
    if (isPlatformBrowser(this.platformId)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  ngOnInit(): void {
    // 1. Always fetch Search Results publicly (Runs on both Server & Browser)
    this.paramsSub = this.route.params.subscribe((params: any) => {
      this.searchQuery = this.formatSearchFromUrl(params['searchQuery'] || '');
      this.isLoading = true;

      const queryParams = this.route.snapshot.queryParams;

      this.currentPage = 1;
      this.offset = 0;
      this.hasMoreData = true;
      this.products = [];
      this.activeFilters = [];
      this.breadcrumbs = [];
      this.categories = [];
      this.brands = [];
      this.colors = [];
      this.sizes = [];
      this.genders = [];
      this.discounts = [];

      this.searchTitle = this.searchQuery
        ? `Searched by "${this.searchQuery}"`
        : 'Search Results';

      this.clearLocalFilters();
      this.syncFiltersFromUrl(queryParams);
      this.lastQueryParamsString = JSON.stringify(queryParams);
      this.scrollToTop();

      if (this.searchQuery) {
        this.getSearchResults(false);
      } else {
        this.isLoading = false;
      }
      this.cdr.detectChanges();
    });

    // 2. Listen to queryParams changes (e.g., selecting another suggestion with the same query, or Back/Forward)
    this.queryParamsSub = this.route.queryParams.subscribe((params) => {
      const currentParamsString = JSON.stringify(params);

      if (this.searchQuery && this.lastQueryParamsString !== currentParamsString) {
        this.lastQueryParamsString = currentParamsString;
        this.syncFiltersFromUrl(params);
        this.fetchFilteredProducts();
      }
    });

    // 3. Browser-only: Check auth & sync protected wishlist/cart status
    if (isPlatformBrowser(this.platformId)) {
      this.checkAuthAndLoadStatus();

      this.authStateSub = this.http.authStateChange$.subscribe((loggedInStatus) => {
        this.zone.run(() => {
          this.isLoggedIn = loggedInStatus;
          if (this.isLoggedIn) {
            if (this.products.length > 0) {
              this.syncProductStatus(this.products);
            }
          } else {
            this.resetProductStatus();
          }
          this.cdr.markForCheck();
          this.cdr.detectChanges();
        });
      });
    }
  }

  checkAuthAndLoadStatus(): void {
    this.storage.get('accessToken').then((token) => {
      this.zone.run(() => {
        this.isAuthChecked = true;
        this.isLoggedIn = !!token;

        // If search products already arrived (e.g., via SSR TransferCache), sync status now
        if (this.isLoggedIn && this.products.length > 0) {
          this.syncProductStatus(this.products);
        }
        this.cdr.markForCheck();
        this.cdr.detectChanges();
      });
    });
  }

  ngAfterViewInit(): void { }

  ngOnDestroy(): void {
    if (this.paramsSub) this.paramsSub.unsubscribe();
    if (this.queryParamsSub) this.queryParamsSub.unsubscribe();
    if (this.authStateSub) this.authStateSub.unsubscribe();
  }

  syncFiltersFromUrl(params: any): void {
    this.categories.forEach(c => c.selected = false);
    this.brands.forEach(b => b.selected = false);
    this.colors.forEach(c => c.selected = false);
    this.sizes.forEach(s => s.selected = false);
    this.genders.forEach(g => g.selected = false);
    this.selectedDiscount = null;

    if (params.categories) {
      const names = params.categories.split(',').map((n: string) => this.decodeName(n).toLowerCase());
      this.categories.forEach(c => c.selected = names.includes(c.name.toLowerCase()));
    }
    if (params.brands) {
      const names = params.brands.split(',').map((n: string) => this.decodeName(n).toLowerCase());
      this.brands.forEach(b => b.selected = names.includes(b.name.toLowerCase()));
    }
    if (params.colors) {
      const names = params.colors.split(',').map((n: string) => this.decodeName(n).toLowerCase());
      this.colors.forEach(c => c.selected = names.includes(c.name.toLowerCase()));
    }
    if (params.sizes) {
      const names = params.sizes.split(',').map((n: string) => this.decodeName(n).toLowerCase());
      this.sizes.forEach(s => s.selected = names.includes(s.name.toLowerCase()));
    }
    if (params.gender) {
      const genderNames = params.gender.split(',').map((n: string) => this.decodeName(n).toLowerCase());
      this.genders.forEach(g => g.selected = genderNames.includes(g.name.toLowerCase()));
    }

    if (params.discount) this.selectedDiscount = Number(params.discount);
    this.minPrice = params.minPrice ? Number(params.minPrice) : 0;
    this.maxPrice = params.maxPrice ? Number(params.maxPrice) : 20000;
    this.currentSortValue = params.sort || 'recommended';
  }

  fetchFilteredProducts(): void {
    this.currentPage = 1;
    this.offset = 0;
    this.hasMoreData = true;
    this.products = [];
    this.generateChips();
    this.scrollToTop();
    this.getSearchResults(false);
  }

  onSortChanged(sortValue: any): void {
    this.currentSortValue = sortValue;
    this.fetchFilteredProducts();
  }

  onScroll(): void {
    if (this.isLoading || this.isFetchingMore || !this.hasMoreData || !this.searchQuery) return;
    this.currentPage++;
    this.offset = (this.currentPage - 1) * this.limit;
    this.getSearchResults(true);
  }

  buildFilterPayload(): any {
    const payload: any = {};
    const queryParams = this.route.snapshot.queryParams;

    if (this.categories.length > 0) {
      const selectedCategories = this.categories.filter((c: any) => c.selected).map((c: any) => c.id);
      if (selectedCategories.length) payload.categoryIds = selectedCategories;
    } else if (queryParams['categories']) {
      payload.categoryNames = queryParams['categories'].split(',').map((n: string) => this.decodeName(n));
    }

    if (this.brands.length > 0) {
      const selectedBrands = this.brands.filter((b: any) => b.selected).map((b: any) => b.name);
      if (selectedBrands.length) payload.brands = selectedBrands;
    } else if (queryParams['brands']) {
      payload.brands = queryParams['brands'].split(',').map((n: string) => this.decodeName(n));
    }

    if (this.colors.length > 0) {
      const selectedColors = this.colors.filter((c: any) => c.selected).map((c: any) => c.name);
      if (selectedColors.length) payload.colors = selectedColors;
    } else if (queryParams['colors']) {
      payload.colors = queryParams['colors'].split(',').map((n: string) => this.decodeName(n));
    }

    if (this.sizes.length > 0) {
      const selectedSizes = this.sizes.filter((sz: any) => sz.selected).map((sz: any) => sz.name);
      if (selectedSizes.length) payload.sizes = selectedSizes;
    } else if (queryParams['sizes']) {
      payload.sizes = queryParams['sizes'].split(',').map((n: string) => this.decodeName(n));
    }

    if (this.genders.length > 0) {
      const selectedGenders = this.genders.filter((g: any) => g.selected).map((g: any) => g.name);
      if (selectedGenders.length) payload.gender = selectedGenders[0];
    } else if (queryParams['gender']) {
      payload.gender = this.decodeName(queryParams['gender'].split(',')[0]);
    }

    if (this.minPrice > 0) payload.minPrice = this.minPrice;
    if (this.maxPrice < 20000) payload.maxPrice = this.maxPrice;

    payload.sort = this.currentSortValue;

    if (this.selectedDiscount) {
      payload.minDiscount = parseInt(this.selectedDiscount, 10);
    } else if (this.discounts.length === 0 && queryParams['discount']) {
      payload.minDiscount = Number(queryParams['discount']);
    }

    return payload;
  }

  updateUrlWithFilters(payload: any): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const queryParams: any = {};
    const routeParams = this.route.snapshot.queryParams;

    if (this.categories.length > 0) {
      const catNames = this.categories.filter(c => c.selected).map(c => this.encodeName(c.name));
      if (catNames.length) queryParams.categories = catNames.join(',');
    } else if (routeParams['categories']) {
      queryParams.categories = routeParams['categories'];
    }

    if (this.brands.length > 0) {
      const brandNames = this.brands.filter(b => b.selected).map(b => this.encodeName(b.name));
      if (brandNames.length) queryParams.brands = brandNames.join(',');
    } else if (routeParams['brands']) {
      queryParams.brands = routeParams['brands'];
    }

    if (this.colors.length > 0) {
      const colorNames = this.colors.filter(c => c.selected).map(c => this.encodeName(c.name));
      if (colorNames.length) queryParams.colors = colorNames.join(',');
    } else if (routeParams['colors']) {
      queryParams.colors = routeParams['colors'];
    }

    if (this.sizes.length > 0) {
      const sizeNames = this.sizes.filter(s => s.selected).map(s => this.encodeName(s.name));
      if (sizeNames.length) queryParams.sizes = sizeNames.join(',');
    } else if (routeParams['sizes']) {
      queryParams.sizes = routeParams['sizes'];
    }

    if (this.genders.length > 0) {
      const genderNames = this.genders.filter(g => g.selected).map(g => this.encodeName(g.name));
      if (genderNames.length) queryParams.gender = genderNames.join(',');
    } else if (routeParams['gender']) {
      queryParams.gender = routeParams['gender'];
    }

    if (payload.minPrice !== undefined) queryParams.minPrice = payload.minPrice;
    if (payload.maxPrice !== undefined) queryParams.maxPrice = payload.maxPrice;

    if (payload.minDiscount) queryParams.discount = payload.minDiscount;
    if (payload.sort && payload.sort !== 'recommended') queryParams.sort = payload.sort;

    this.lastQueryParamsString = JSON.stringify(queryParams);

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: queryParams,
      replaceUrl: true
    });
  }

  generateChips(): void {
    this.activeFilters = [];
    this.categories.filter(c => c.selected).forEach(c => this.activeFilters.push({ type: 'category', label: c.name, ref: c }));
    this.brands.filter(b => b.selected).forEach(b => this.activeFilters.push({ type: 'brand', label: b.name, ref: b }));
    this.colors.filter(c => c.selected).forEach(c => this.activeFilters.push({ type: 'color', label: c.name, ref: c }));
    this.sizes.filter(s => s.selected).forEach(s => this.activeFilters.push({ type: 'size', label: s.name, ref: s }));
    this.genders.filter(g => g.selected).forEach(g => this.activeFilters.push({ type: 'gender', label: g.name, ref: g }));

    if (this.selectedDiscount) {
      const d = this.discounts.find(x => x.value === this.selectedDiscount);
      if (d) this.activeFilters.push({ type: 'discount', label: d.label, ref: d });
    }

    if (this.currentSortValue && this.currentSortValue !== 'recommended') {
      const sortTitle = this.currentSortValue.replace(/_/g, ' ').toUpperCase();
      this.activeFilters.push({ type: 'sort', label: `Sort: ${sortTitle}`, ref: null });
    }
  }

  onRemoveFilter(chip: any): void {
    if (['category', 'brand', 'color', 'size', 'gender'].includes(chip.type)) {
      chip.ref.selected = false;
    } else if (chip.type === 'discount') {
      this.selectedDiscount = null;
      this.discounts.forEach(d => d.selected = false);
    } else if (chip.type === 'sort') {
      this.currentSortValue = 'recommended';
    }
    this.fetchFilteredProducts();
  }

  clearLocalFilters(): void {
    this.categories.forEach(c => c.selected = false);
    this.brands.forEach(b => b.selected = false);
    this.colors.forEach(c => c.selected = false);
    this.sizes.forEach(s => s.selected = false);
    this.genders.forEach(g => g.selected = false);
    this.selectedDiscount = null;

    this.minPrice = 0;
    this.maxPrice = 20000;
    this.currentSortValue = 'recommended';
  }

  clearAllFilters(): void {
    this.clearLocalFilters();
    this.fetchFilteredProducts();
  }

  getSearchResults(isLoadMore: boolean = false): void {
    if (isLoadMore) {
      this.isFetchingMore = true;
    } else {
      this.isLoading = true;
    }

    const payload = this.buildFilterPayload();
    this.updateUrlWithFilters(payload);

    this.http.searchProducts(this.searchQuery, payload, this.limit, this.offset).subscribe({
      next: (res: any) => {
        this.zone.run(() => {
          this.totalCount = res.metadata?.totalItems || 0;

          if (res.metadata?.breadcrumb) {
            if (typeof res.metadata.breadcrumb === 'string') {
              const segments = res.metadata.breadcrumb.split(' / ');
              this.breadcrumbs = segments.map((seg: string, i: number) => ({
                name: seg,
                slug: i === 0 ? '/' : this.encodeName(seg)
              }));
            } else {
              this.breadcrumbs = res.metadata.breadcrumb;
            }
          } else {
            this.breadcrumbs = [
              { name: 'Home', slug: '/' },
              { name: `Search: ${this.searchQuery}`, slug: '' }
            ];
          }

          const newProducts = (res.data || []).map((p: any) => ({
            ...p,
            original: p.price,
            price: p.offerPrice,
            discount: p.discount > 0 ? `(${p.discount}% OFF)` : '',
            size: p.availableSizes ? p.availableSizes.join(', ') : '',
            isWishlist: false,
            isCart: false
          }));

          this.products = isLoadMore
            ? [...this.products, ...newProducts]
            : newProducts;

          this.hasMoreData = (res.data || []).length === this.limit;

          if (res.filters) {
            const urlParams = this.route.snapshot.queryParams;

            const mergeStateNoBlink = (localArray: any[], apiArray: any[], matchKey: string, urlParamKey?: string) => {
              if (!apiArray) return [];
              if (!localArray || localArray.length === 0) {
                const rawUrlVal = urlParamKey ? urlParams[urlParamKey] : null;
                const urlNames = rawUrlVal
                  ? rawUrlVal.split(',').map((n: string) => this.decodeName(n).toLowerCase())
                  : [];

                return apiArray.map((apiItem: any) => {
                  const matchedFromUrl =
                    urlNames.length > 0 &&
                    apiItem.name &&
                    urlNames.includes(apiItem.name.toLowerCase());
                  return { ...apiItem, selected: !!apiItem.checked || matchedFromUrl };
                });
              }
              return apiArray.map((apiItem: any) => {
                const localItem = localArray.find((l: any) => l[matchKey] === apiItem[matchKey]);
                if (localItem) {
                  localItem.count = apiItem.count;
                  return localItem;
                }
                return { ...apiItem, selected: !!apiItem.checked };
              });
            };

            this.categories = mergeStateNoBlink(this.categories, res.filters.categories, 'id', 'categories');
            this.brands = mergeStateNoBlink(this.brands, res.filters.brands, 'name', 'brands');
            this.colors = mergeStateNoBlink(this.colors, res.filters.colors, 'name', 'colors');
            this.sizes = mergeStateNoBlink(this.sizes, res.filters.sizes, 'name', 'sizes');
            this.genders = mergeStateNoBlink(this.genders, res.filters.gender, 'name', 'gender');

            if (res.filters.discountRanges) {
              this.discounts = res.filters.discountRanges.map((d: any) => {
                const parsedValue = parseInt(d.name, 10) || 0;
                const localDiscount = this.discounts.find(ld => ld.value === parsedValue);
                return localDiscount ? localDiscount : {
                  label: d.name,
                  value: parsedValue,
                  selected: this.selectedDiscount === parsedValue ? true : !!d.checked
                };
              });

              if (!this.selectedDiscount) {
                const activeDiscount = this.discounts.find(d => d.selected);
                this.selectedDiscount = activeDiscount ? activeDiscount.value : null;
              }
            }
          }

          this.generateChips();
          this.isLoading = false;
          this.isFetchingMore = false;
          this.cdr.markForCheck();
          this.cdr.detectChanges();

          // Only sync status for the newly fetched chunk (initial load, filters, and infinite scroll)
          if (isPlatformBrowser(this.platformId) && this.isLoggedIn && newProducts.length > 0) {
            this.syncProductStatus(newProducts);
          }
        });
      },
      error: (err) => {
        console.error('Search API failed:', err);
        this.zone.run(() => {
          this.isLoading = false;
          this.isFetchingMore = false;
          this.cdr.markForCheck();
          this.cdr.detectChanges();
        });
      }
    });
  }

  private syncProductStatus(targetProducts: any[]): void {
    const productIds = Array.from(
      new Set(
        targetProducts
          .map(p => Number(p.productId ?? p.id))
          .filter(id => !isNaN(id))
      )
    );

    if (productIds.length === 0) return;

    this.http.getProductStatus({ productIds }).subscribe({
      next: (res: any) => {
        this.zone.run(() => {
          const statusList = Array.isArray(res) ? res : (res?.data || []);
          const statusMap = new Map<number, any>(
            statusList.map((item: any) => [Number(item.productId), item])
          );

          this.products = this.products.map(p => {
            const status = statusMap.get(Number(p.productId ?? p.id));
            return status
              ? {
                ...p,
                isWishlist: !!(status.isWishlist ?? status.wishlist),
                isCart: !!(status.isCart ?? status.cart)
              }
              : p;
          });
          this.cdr.markForCheck();
          this.cdr.detectChanges();
        });
      },
      error: (err) => {
        console.error('Failed to sync search product status:', err);
      }
    });
  }

  private resetProductStatus(): void {
    this.products = this.products.map(p => ({ ...p, isWishlist: false, isCart: false }));
  }
}