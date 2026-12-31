import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ChangeDetectorRef, Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, inject, NgZone, OnDestroy, OnInit, PLATFORM_ID, signal, ViewChild } from '@angular/core';
import { Header } from '../../layout/header/header';
import { Footer } from '../../layout/footer/footer';
import { Toast } from '../../core/services/toast/toast';
import { Loading } from '../../core/services/loading/loading';
import { RouterLink, RouterModule } from '@angular/router';
import { Http } from '../../core/services/api/http';
import { CommonProductSwiper } from '../../layout/common-product-swiper/common-product-swiper';
import { CommonProductGrid } from '../../layout/common-product-grid/common-product-grid';
import { CommonCategory } from '../../layout/common-category/common-category';
import { Subscription } from 'rxjs';
import { Storage } from '../../core/services/storage/storage';
import { Alert } from '../../core/services/alert/alert';

@Component({
  selector: 'app-home',
  standalone: true,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  imports: [
    Header, Footer, CommonModule, RouterModule, RouterLink, CommonProductSwiper, CommonProductGrid, CommonCategory
  ],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home implements OnInit, OnDestroy {

  @ViewChild('swiperRefBanner') swiperRefBanner!: ElementRef;
  hoverTimers = new WeakMap<any, any>();
  currentYear: number = new Date().getFullYear();
  private readonly heroWord = 'Fluidity.';
  typedWord = signal<string>(this.heroWord);
  private typingTimer: any;
  private isBannerInitialized = false;

  isAuthChecked: boolean = false;
  isLoggedIn: boolean = false;

  // Independent loading states for Home 1 (fast) & Home 2 (slower)
  isHome1Loading: boolean = true;
  isHome2Loading: boolean = true;

  // Skeleton placeholder counts
  readonly brandSkeletons = Array(6).fill(0);
  readonly categorySkeletons = Array(6).fill(0);
  readonly productSwiperSkeletons = Array(4).fill(0);
  readonly productGridSkeletons = Array(8).fill(0);

  // Home 1 Data
  latestProductImage: string = '';
  private readonly fallbackHeroImage = 'https://rukminim2.flixcart.com/image/612/612/xif0q/sari/s/y/w/free-tiranga9601-smc-sareemall-unstitched-original-imah8eqbkzewzq6z.jpeg?q=70';
  banners: any[] = [];
  brands: any[] = [];
  categories: any[] = [];

  // Home 2 Data
  trendingProducts: any[] = [];
  discountedProducts: any[] = [];

  private authStateSub!: Subscription;
  private http = inject(Http);
  private toast = inject(Toast);
  private loading = inject(Loading);
  private platformId = inject(PLATFORM_ID);
  private cdr = inject(ChangeDetectorRef);
  private storage = inject(Storage);
  private zone = inject(NgZone);
  private alert = inject(Alert);

  bannerSwiperConfig = signal({
    cssMode: true,
    spaceBetween: 16,
    loop: true,
    speed: 650,
    grabCursor: true,
    autoplay: {
      delay: 3500,
      disableOnInteraction: false,
      pauseOnMouseEnter: true
    },
    pagination: {
      el: '.banner-pagination',
      clickable: true
    },
    navigation: {
      nextEl: '.banner-next',
      prevEl: '.banner-prev'
    },
    breakpoints: {
      0: { slidesPerView: 1, spaceBetween: 12 },
      576: { slidesPerView: 1, spaceBetween: 14 },
      768: { slidesPerView: 1, spaceBetween: 16 },
      1024: { slidesPerView: 1, spaceBetween: 20 },
      1280: { slidesPerView: 1, spaceBetween: 22 }
    }
  });

  constructor() { }

  ngOnInit() {
    // 1. Fetch BOTH Home 1 & Home 2 publicly (Runs on Server & Browser via TransferCache)
    this.getHome1Data();
    this.getHome2Data();

    // 2. Browser-only: Animations + Protected product status sync
    if (isPlatformBrowser(this.platformId)) {
      this.startTypewriter();
      this.checkAuthAndLoadStatus();

      this.authStateSub = this.http.authStateChange$.subscribe((loggedInStatus) => {
        this.zone.run(() => {
          this.isLoggedIn = loggedInStatus;
          if (this.isLoggedIn) {
            this.syncProductStatus();
          } else {
            this.resetProductStatus();
          }
          this.cdr.detectChanges();
        });
      });
    }
  }

  checkAuthAndLoadStatus() {
    this.storage.get('accessToken').then(token => {
      this.zone.run(() => {
        this.isAuthChecked = true;
        this.isLoggedIn = !!token;

        // If Home 2 already finished loading (e.g., via SSR TransferCache), sync status now
        if (this.isLoggedIn && (this.trendingProducts.length > 0 || this.discountedProducts.length > 0)) {
          this.syncProductStatus();
        }
        this.cdr.detectChanges();
      });
    });
  }

  getHome1Data() {
    if (this.banners.length === 0) {
      this.isHome1Loading = true;
    }

    this.http.getHome1().subscribe({
      next: (res: any) => {
        if (res.status && res.data) {
          this.latestProductImage = res.data.latestProductImage || this.fallbackHeroImage;
          this.banners = res.data.banners || [];
          this.brands = res.data.topBrands || [];
          this.categories = res.data.topCategories || [];
        } else {
          this.latestProductImage = this.fallbackHeroImage;
        }

        this.isHome1Loading = false;
        this.cdr.detectChanges();

        if (isPlatformBrowser(this.platformId) && this.banners.length > 0) {
          this.initBannerSwiper();
        }
      },
      error: (err) => {
        console.error('Failed to load Home 1 data:', err);
        this.latestProductImage = this.fallbackHeroImage;
        this.isHome1Loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  getHome2Data() {
    if (this.trendingProducts.length === 0 && this.discountedProducts.length === 0) {
      this.isHome2Loading = true;
    }

    this.http.getHome2().subscribe({
      next: (res: any) => {
        if (res.status && res.data) {
          const mapProduct = (p: any) => ({
            ...p,
            original: p.price,
            price: p.offerPrice,
            discount: p.discount > 0 ? `(${p.discount}% OFF)` : '',
            size: p.availableSizes ? p.availableSizes.join(', ') : '',
            isWishlist: false,
            isCart: false
          });

          this.trendingProducts = (res.data.trendingProducts || []).map(mapProduct);
          this.discountedProducts = (res.data.discountedProducts || []).map(mapProduct);
        }

        this.isHome2Loading = false;
        this.cdr.detectChanges();

        // If auth check already finished and user is logged in, fetch wishlist/cart status
        if (isPlatformBrowser(this.platformId) && this.isLoggedIn) {
          this.syncProductStatus();
        }
      },
      error: (err) => {
        console.error('Failed to load Home 2 data:', err);
        this.isHome2Loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  syncProductStatus() {
    const allProducts = [...this.trendingProducts, ...this.discountedProducts];
    const productIds = Array.from(
      new Set(
        allProducts
          .map(p => Number(p.productId ?? p.id))
          .filter(id => !isNaN(id))
      )
    );

    if (productIds.length === 0) return;

    this.http.getProductStatus({ productIds }).subscribe({
      next: (res: any) => {
        const statusList = Array.isArray(res) ? res : (res?.data || []);
        const statusMap = new Map<number, any>(
          statusList.map((item: any) => [Number(item.productId), item])
        );

        const applyStatus = (p: any) => {
          const status = statusMap.get(Number(p.productId ?? p.id));
          return status
            ? {
              ...p,
              isWishlist: !!(status.isWishlist ?? status.wishlist),
              isCart: !!(status.isCart ?? status.cart)
            }
            : p;
        };

        this.trendingProducts = this.trendingProducts.map(applyStatus);
        this.discountedProducts = this.discountedProducts.map(applyStatus);
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to sync product status:', err);
      }
    });
  }

  private resetProductStatus() {
    this.trendingProducts = this.trendingProducts.map(p => ({ ...p, isWishlist: false, isCart: false }));
    this.discountedProducts = this.discountedProducts.map(p => ({ ...p, isWishlist: false, isCart: false }));
  }

  private initBannerSwiper() {
    setTimeout(() => {
      if (this.swiperRefBanner?.nativeElement && !this.isBannerInitialized) {
        Object.assign(this.swiperRefBanner.nativeElement, this.bannerSwiperConfig());
        this.swiperRefBanner.nativeElement.initialize();
        this.isBannerInitialized = true;
      }
    }, 100);
  }

  ngOnDestroy() {
    if (this.authStateSub) this.authStateSub.unsubscribe();
    if (this.typingTimer) {
      clearTimeout(this.typingTimer);
    }
  }

  private startTypewriter() {
    let charIndex = this.heroWord.length;
    let isDeleting = true;

    const tick = () => {
      if (isDeleting) {
        charIndex--;
        this.typedWord.set(this.heroWord.slice(0, charIndex));

        if (charIndex === 0) {
          isDeleting = false;
          this.typingTimer = setTimeout(tick, 450);
          return;
        }
        this.typingTimer = setTimeout(tick, 75);
      } else {
        charIndex++;
        this.typedWord.set(this.heroWord.slice(0, charIndex));

        if (charIndex === this.heroWord.length) {
          isDeleting = true;
          this.typingTimer = setTimeout(tick, 2200);
          return;
        }
        this.typingTimer = setTimeout(tick, 115);
      }
    };

    this.typingTimer = setTimeout(tick, 1800);
  }

  scrollToSection(sectionId: string) {
    if (isPlatformBrowser(this.platformId)) {
      const element = document.getElementById(sectionId);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }
}