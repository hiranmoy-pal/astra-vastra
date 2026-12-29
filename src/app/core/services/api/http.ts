import { HttpClient, HttpContext, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { SKIP_AUTH } from '../../interceptors/auth/auth-interceptor';
import { catchError, Observable, shareReplay, Subject, timer } from 'rxjs';

@Injectable({
  providedIn: 'root',
})

export class Http {

  private baseUrl = 'http://localhost:8080';
  private userProfileCache$: Observable<any> | null = null;
  public authStateChange$ = new Subject<boolean>();
  public profileUpdate$ = new Subject<void>();
  private menuCache$: Observable<any> | null = null;
  private home1Cache$: Observable<any> | null = null;
  private home2Cache$: Observable<any> | null = null;
  private lastHome2AuthState: boolean | null = null;

  constructor(private http: HttpClient) { }

  // ================== PUBLIC APIs (Skip Interceptor) =================== //

  sentOtp(email: any) {
    return this.http.post(this.baseUrl + '/api/auth/send-otp', email, { context: new HttpContext().set(SKIP_AUTH, true) });
  }

  verifyOtp(payload: any) {
    return this.http.post(this.baseUrl + '/api/auth/verify-otp', payload, { context: new HttpContext().set(SKIP_AUTH, true) });
  }

  register(payload: any, token: string | null) {
    let headers = new HttpHeaders();
    if (token) {
      headers = headers.set('Authorization', "Bearer " + token);
    }
    return this.http.post(this.baseUrl + '/api/auth/register', payload, { headers, context: new HttpContext().set(SKIP_AUTH, true) });
  }

  refreshTokenAPI(payload: { refreshToken: string }) {
    const headers = new HttpHeaders().set('Authorization', `Bearer ${payload.refreshToken}`);
    return this.http.post(this.baseUrl + '/api/auth/refresh', {}, { headers: headers, context: new HttpContext().set(SKIP_AUTH, true) });
  }

  resendOtp(payload: any) {
    return this.http.post(this.baseUrl + '/api/auth/resend-otp', payload, { context: new HttpContext().set(SKIP_AUTH, true) });
  }

  getLocation(pincode: any) {
    return this.http.get("https://api.postalpincode.in/pincode/" + pincode, { context: new HttpContext().set(SKIP_AUTH, true) })
  }

  getMenu(): Observable<any> {
    if (this.menuCache$) {
      return this.menuCache$;
    }
    this.menuCache$ = this.http.get(this.baseUrl + '/api/catalog/menu', {
      context: new HttpContext().set(SKIP_AUTH, true)
    }).pipe(
      shareReplay(1),
      catchError(err => {
        this.menuCache$ = null;
        throw err;
      })
    );
    timer(900000).subscribe(() => {
      this.menuCache$ = null;
    });
    return this.menuCache$;
  }

  getCategories(id: any) {
    return this.http.get(this.baseUrl + '/api/categories/categoryId/' + id, { context: new HttpContext().set(SKIP_AUTH, true) });
  }

  getHome1(): Observable<any> {
    if (this.home1Cache$) {
      return this.home1Cache$;
    }
    this.home1Cache$ = this.http.get(this.baseUrl + '/api/home/page1', {
      context: new HttpContext().set(SKIP_AUTH, true)
    }).pipe(
      shareReplay(1),
      catchError(err => {
        this.home1Cache$ = null;
        throw err;
      })
    );
    return this.home1Cache$;
  }

  getSearchSuggestions(query: string) {
    const encoded = encodeURIComponent(query.trim());
    return this.http.get(this.baseUrl + "/api/products/search/suggestions/" + encoded + "/limit/10", { context: new HttpContext().set(SKIP_AUTH, true) });
  }

  // ================== PUBLIC & PROTECTED APIs =================== //

  getHome2(isLoggedIn: boolean = false): Observable<any> {
    // Refresh cache if auth state changed (to get updated isWishlist flags)
    if (this.home2Cache$ && this.lastHome2AuthState === isLoggedIn) {
      return this.home2Cache$;
    }
    this.lastHome2AuthState = isLoggedIn;

    const options = isLoggedIn
      ? {}
      : { context: new HttpContext().set(SKIP_AUTH, true) };

    this.home2Cache$ = this.http.get(this.baseUrl + '/api/home/page2', options).pipe(
      shareReplay(1),
      catchError(err => {
        this.home2Cache$ = null;
        throw err;
      })
    );
    return this.home2Cache$;
  }

  clearHome2Cache() {
    this.home2Cache$ = null;
  }

  getProductDetails(productId: any, isLoggedIn: boolean = false) {
    const options = isLoggedIn
      ? {}
      : { context: new HttpContext().set(SKIP_AUTH, true) };

    return this.http.get(this.baseUrl + '/api/products/' + productId + '/details', options);
  }

  getProductList(catId: any, payload: any, limit: number, offset: number, isLoggedIn: boolean = false) {
    const options = isLoggedIn
      ? {}
      : { context: new HttpContext().set(SKIP_AUTH, true) };

    return this.http.post(
      this.baseUrl + '/api/products/filter/categoryid/' + catId + '/limit/' + limit + '/offset/' + offset,
      payload,
      options
    );
  }

  searchProducts(searchQuery: any, payload: any, limit: number, offset: number, isLoggedIn: boolean = false) {
    const options = isLoggedIn
      ? {}
      : { context: new HttpContext().set(SKIP_AUTH, true) };

    return this.http.post(
      this.baseUrl + '/api/products/search/' + searchQuery + '/limit/' + limit + '/offset/' + offset,
      payload,
      options
    );
  }

  // ================== PROTECTED APIs =================== //

  getUserProfile(): Observable<any> {
    if (this.userProfileCache$) {
      return this.userProfileCache$;
    }
    this.userProfileCache$ = this.http.get(this.baseUrl + '/api/user/profile').pipe(
      shareReplay(1),
      catchError(err => {
        this.userProfileCache$ = null;
        throw err;
      })
    );
    return this.userProfileCache$;
  }

  clearProfileCache() {
    this.userProfileCache$ = null;
  }

  logoutUserProfile() {
    this.clearProfileCache();
    return this.http.get(this.baseUrl + '/api/auth/logout');
  }

  updateUserProfile(payload: any) {
    return this.http.post(this.baseUrl + '/api/user/edit-profile', payload);
  }

  getAddressTypes() {
    return this.http.get(this.baseUrl + '/api/user/address-type');
  }

  getAddressList() {
    return this.http.get(this.baseUrl + '/api/user/address-list')
  }

  saveAddress(payload: any) {
    return this.http.post(this.baseUrl + '/api/user/save-address', payload);
  }

  deleteAddress(payload: any) {
    return this.http.post(this.baseUrl + '/api/user/delete-address', payload);
  }

  addToCart(payload: any) {
    return this.http.post(this.baseUrl + '/api/cart/add-items', payload);
  }

  updateCart(payload: any) {
    return this.http.post(this.baseUrl + '/api/cart/update-items', payload);
  }

  getCartList(payload: any) {
    return this.http.post(this.baseUrl + '/api/cart/items/selection', payload);
  }

  removeCartItems(payload: { cartItemId: number[] }) {
    return this.http.delete(this.baseUrl + '/api/cart/items/remove', { body: payload });
  }

  addToWishlist(payload: any) {
    return this.http.post(this.baseUrl + '/api/wishlist/add-items', payload);
  }

  getWishlist() {
    return this.http.get(this.baseUrl + '/api/wishlist/get-items');
  }

  removeWishlistItems(id: any) {
    return this.http.delete(this.baseUrl + '/api/wishlist/remove/' + id);
  }

}
