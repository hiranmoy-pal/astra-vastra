import { AfterViewInit, ChangeDetectorRef, Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, inject, NgZone, OnDestroy, OnInit, PLATFORM_ID, signal, ViewChild } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router, RouterLink, RouterModule } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import { Header } from '../../layout/header/header';
import { Footer } from '../../layout/footer/footer';
import { ProfileMenu } from '../../layout/profile-menu/profile-menu';
import { Toast } from '../../core/services/toast/toast';
import { Loading } from '../../core/services/loading/loading';
import { CommonProductGrid } from '../../layout/common-product-grid/common-product-grid';
import { CommonProductSwiper } from '../../layout/common-product-swiper/common-product-swiper';
import { Http } from '../../core/services/api/http';
import { Storage } from '../../core/services/storage/storage';
import { Subscription } from 'rxjs';
import { Alert } from '../../core/services/alert/alert';
import { ImageViewer } from '../../layout/image-viewer/image-viewer';

export interface IBreadcrumb { id: number | null; name: string; slug: string; }
export interface IRatingDivision { rating: number; count: number; percentage: number; }
export interface IRating { averageRating: number; totalCount: number; ratingDivision: IRatingDivision[]; }
export interface IPrice { price: number; offerPrice: number; discount: number; }
export interface IColor { name: string; checked: boolean; image: string; url: string; }
export interface ISizeOption {
  id: number | null;
  size: string;
  price: number | null;
  offerPrice?: number | null;
  discount?: number | null;
  available: boolean;
  product_left: string | null;
}
export interface ISize { sizeChart: string; sizeList: ISizeOption[]; }
export interface ISpecification { label: string; value: string; }
export interface IDetailedInfo { description: string; specification: ISpecification[]; }
export interface ICustomerReview { customerName: string; date: string; review: string; rating: number; }

export interface IProductDetails {
  breadcrumb: IBreadcrumb[];
  name: string;
  summary: string;
  images: string[];
  rating: IRating;
  price: IPrice;
  color: IColor[];
  size: ISize;
  sellerName: string;
  productDetails: IDetailedInfo;
  customerReview: ICustomerReview[];
  isWishlist?: boolean;
  isCart?: boolean;
}

@Component({
  selector: 'app-product-details',
  standalone: true,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  imports: [
    Header, Footer, CommonModule, RouterModule, RouterLink, ProfileMenu, ReactiveFormsModule,
    CommonProductGrid, CommonProductSwiper, ImageViewer
  ],
  templateUrl: './product-details.html',
  styleUrl: './product-details.scss',
})
export class ProductDetails implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('mainSwiper') mainSwiper!: ElementRef;
  @ViewChild('thumbSwiper') thumbSwiper!: ElementRef;

  activeIndex = signal<number>(0);
  productDetails: IProductDetails | null = null;
  productId: any;
  selectedSize = signal<string>('');
  activeAccordion = signal<string>('description');

  isAuthChecked: boolean = false;
  isLoggedIn: boolean = false;
  isAddedToCart = signal<boolean>(false);
  isWishlisted = signal<boolean>(false);

  isViewerOpen = signal<boolean>(false);
  viewerImages = signal<string | string[]>([]);
  viewerInitialIndex = signal<number>(0);
  viewerTitle = signal<string>('');

  products: any[] = [];

  private authStateSub!: Subscription;
  private http = inject(Http);
  private cdr = inject(ChangeDetectorRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private loadingService = inject(Loading);
  private toastService = inject(Toast);
  private platformId = inject(PLATFORM_ID);
  private storage = inject(Storage);
  private alertService = inject(Alert);
  private zone = inject(NgZone);

  mainSwiperConfig = signal({
    slidesPerView: 1,
    loop: true,
    autoplay: { delay: 3000, disableOnInteraction: false },
    navigation: { nextEl: '.gallery-next', prevEl: '.gallery-prev' }
  });

  thumbSwiperConfig = signal({
    direction: 'vertical',
    spaceBetween: 12,
    watchSlidesProgress: true,
    breakpoints: {
      0: { direction: 'horizontal', slidesPerView: 4 },
      768: { direction: 'vertical', slidesPerView: 4 }
    }
  });

  ngOnInit() {
    // 1. Always fetch Product Details publicly (Runs on both Server & Browser via TransferCache)
    this.route.params.subscribe((params: any) => {
      this.productId = params.productId;
      this.selectedSize.set('');
      this.activeIndex.set(0);
      this.isAddedToCart.set(false);
      this.isWishlisted.set(false);

      if (this.productId) {
        this.getProductDetails(this.productId);
      }
    });

    // 2. Browser-only: Check auth & sync protected wishlist/cart status
    if (isPlatformBrowser(this.platformId)) {
      this.checkAuthAndLoadStatus();

      this.authStateSub = this.http.authStateChange$.subscribe((loggedInStatus) => {
        this.zone.run(() => {
          this.isLoggedIn = loggedInStatus;
          if (this.isLoggedIn && this.productId) {
            this.syncProductStatus();
          } else {
            this.resetProductStatus();
          }
          this.cdr.detectChanges();
        });
      });
    }
  }

  ngOnDestroy() {
    if (this.authStateSub) this.authStateSub.unsubscribe();
  }

  checkAuthAndLoadStatus() {
    this.storage.get('accessToken').then(token => {
      this.zone.run(() => {
        this.isAuthChecked = true;
        this.isLoggedIn = !!token;

        // If product details already loaded (e.g., via SSR TransferCache), sync status now
        if (this.isLoggedIn && this.productId && this.productDetails) {
          this.syncProductStatus();
        }
        this.cdr.detectChanges();
      });
    });
  }

  getProductDetails(productId: any, silent: boolean = false) {
    const showLoader = !silent && !this.productDetails && isPlatformBrowser(this.platformId);
    if (showLoader) {
      this.loadingService.show();
    }

    this.http.getProductDetails(productId).subscribe({
      next: (res: any) => {
        const data = res.data || res;
        if (data && Object.keys(data).length > 0) {
          this.productDetails = data;
          this.initializeSwipers();

          // If auth check already finished and user is logged in, fetch wishlist & cart status
          if (isPlatformBrowser(this.platformId) && this.isLoggedIn) {
            this.syncProductStatus();
          }
        } else if (!silent) {
          this.toastService.show(res.message || 'Product details not found', 'error');
        }
        if (showLoader) {
          this.loadingService.hide();
        }
        this.cdr.detectChanges();
      },
      error: () => {
        if (!silent) {
          this.toastService.show('Something went wrong. Please try again.', 'error');
        }
        if (showLoader) {
          this.loadingService.hide();
        }
        this.cdr.detectChanges();
      }
    });
  }

  private syncProductStatus() {
    const currentId = Number(this.productId);
    if (isNaN(currentId)) return;

    // Include related/similar product IDs if loaded so everything syncs in 1 call
    const relatedIds = (this.products || [])
      .map(p => Number(p.productId ?? p.id))
      .filter(id => !isNaN(id));

    const productIds = Array.from(new Set([currentId, ...relatedIds]));

    this.http.getProductStatus({ productIds }).subscribe({
      next: (res: any) => {
        const statusList = Array.isArray(res) ? res : (res?.data || []);
        const statusMap = new Map<number, any>(
          statusList.map((item: any) => [Number(item.productId), item])
        );

        const mainStatus = statusMap.get(currentId);
        if (mainStatus) {
          const isWishlist = !!(mainStatus.isWishlist ?? mainStatus.wishlist);
          const isCart = !!(mainStatus.isCart ?? mainStatus.cart);

          this.isWishlisted.set(isWishlist);
          this.isAddedToCart.set(isCart);

          if (this.productDetails) {
            this.productDetails = {
              ...this.productDetails,
              isWishlist,
              isCart
            };
          }
        }

        if (this.products.length > 0) {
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
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to sync product status:', err);
      }
    });
  }

  private resetProductStatus() {
    this.isWishlisted.set(false);
    this.isAddedToCart.set(false);

    if (this.productDetails) {
      this.productDetails = { ...this.productDetails, isWishlist: false, isCart: false };
    }

    if (this.products.length > 0) {
      this.products = this.products.map(p => ({ ...p, isWishlist: false, isCart: false }));
    }
  }

  ngAfterViewInit() {
    this.initializeSwipers();
  }

  initializeSwipers() {
    if (isPlatformBrowser(this.platformId) && this.productDetails?.images?.length) {
      setTimeout(() => {
        if (this.mainSwiper?.nativeElement) {
          Object.assign(this.mainSwiper.nativeElement, this.mainSwiperConfig());
          this.mainSwiper.nativeElement.initialize();
        }
        if (this.thumbSwiper?.nativeElement) {
          Object.assign(this.thumbSwiper.nativeElement, this.thumbSwiperConfig());
          this.thumbSwiper.nativeElement.initialize();
        }
        const mainSwiperEl = this.mainSwiper?.nativeElement?.swiper;
        if (mainSwiperEl) {
          mainSwiperEl.on('realIndexChange', () => {
            this.activeIndex.set(mainSwiperEl.realIndex);
            if (this.thumbSwiper?.nativeElement?.swiper) {
              this.thumbSwiper.nativeElement.swiper.slideTo(this.activeIndex());
            }
            this.cdr.detectChanges();
          });
        }
      }, 300);
    }
  }

  goToSlide(index: number) {
    this.activeIndex.set(index);
    if (this.mainSwiper?.nativeElement?.swiper) {
      this.mainSwiper.nativeElement.swiper.slideToLoop(index);
    }
  }

  getStarsArray(rating: number): number[] {
    return Array(Math.round(rating || 0)).fill(0).map((_, i) => i + 1);
  }

  get activePrice(): IPrice | null {
    if (!this.productDetails) return null;

    const selected = this.productDetails.size?.sizeList?.find(
      s => s.size === this.selectedSize()
    );

    if (selected && (selected.offerPrice != null || selected.price != null)) {
      return {
        price: selected.price ?? this.productDetails.price?.price ?? 0,
        offerPrice: selected.offerPrice ?? selected.price ?? this.productDetails.price?.offerPrice ?? 0,
        discount: selected.discount ?? 0
      };
    }

    return this.productDetails.price || null;
  }

  selectSize(size: string, available: boolean) {
    if (available) {
      this.selectedSize.set(size);
      this.isAddedToCart.set(false);
    }
  }

  toggleAccordion(section: string) {
    this.activeAccordion.update(val => val === section ? '' : section);
  }

  async addToBag() {
    if (!this.isLoggedIn) {
      const isConfirmed = await this.alertService.show({
        title: 'Login Required',
        message: 'You have to login to add items to your cart.',
        confirmText: 'Login',
        cancelText: 'Cancel'
      });

      if (isConfirmed) {
        this.router.navigate(['/login']);
      }
      return;
    }

    if (!this.selectedSize()) {
      this.toastService.show('You have to select a size to add to cart.', 'warning');
      const sizeSection = document.getElementById('size-selection-section');
      if (sizeSection) {
        sizeSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    const sizeData = this.productDetails?.size?.sizeList?.find(s => s.size === this.selectedSize());
    const variantId = sizeData?.id || 0;

    const payload = {
      productId: Number(this.productId),
      variantId: variantId,
      quantity: 1
    };

    this.loadingService.show();
    this.http.addToCart(payload).subscribe({
      next: (res: any) => {
        this.loadingService.hide();
        if (res.status) {
          this.toastService.show(res.message, 'success');
          this.isAddedToCart.set(true);
        } else {
          this.toastService.show(res.message, 'error');
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.loadingService.hide();
        this.toastService.show('Something went wrong. Please try again!', 'error');
        this.cdr.detectChanges();
      }
    });
  }

  async toggleWishlist() {
    if (!this.isLoggedIn) {
      const isConfirmed = await this.alertService.show({
        title: 'Login Required',
        message: 'You have to login to add items to your wishlist.',
        confirmText: 'Login',
        cancelText: 'Cancel'
      });

      if (isConfirmed) {
        this.router.navigate(['/login']);
      }
      return;
    }

    if (!this.isWishlisted()) {
      this.loadingService.show();
      this.http.addToWishlist({ productId: [Number(this.productId)] }).subscribe({
        next: (res: any) => {
          this.loadingService.hide();
          if (res.status) {
            this.isWishlisted.set(true);
          } else {
            this.toastService.show(res.message || 'Failed to add to wishlist', 'error');
          }
          this.cdr.detectChanges();
        },
        error: () => {
          this.loadingService.hide();
          this.toastService.show('Something went wrong. Please try again!', 'error');
          this.cdr.detectChanges();
        }
      });
    } else {
      // Remove from Wishlist
      this.toastService.show('Go to wishlist', 'warning');
      // const idToRemove = Number(this.productId);
      // this.loadingService.show();
      // this.http.removeWishlistItems(idToRemove).subscribe({
      //   next: (res: any) => {
      //     this.loadingService.hide();
      //     if (res.status) {
      //       this.isWishlisted.set(false);
      //       this.toastService.show(res.message || 'Removed from wishlist', 'success');
      //     } else {
      //       this.toastService.show(res.message || 'Failed to remove from wishlist', 'error');
      //     }
      //     this.cdr.detectChanges();
      //   },
      //   error: () => {
      //     this.loadingService.hide();
      //     this.toastService.show('Something went wrong. Please try again!', 'error');
      //     this.cdr.detectChanges();
      //   }
      // });
    }
  }

  openImageViewer(images: string | string[], index: number = 0, title: string = '') {
    this.viewerImages.set(images);
    this.viewerInitialIndex.set(index);
    this.viewerTitle.set(title);
    this.isViewerOpen.set(true);
  }

  closeImageViewer() {
    this.isViewerOpen.set(false);
  }
}