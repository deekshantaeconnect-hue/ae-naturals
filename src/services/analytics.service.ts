// src/services/analytics.service.ts

import { apiClient } from "@/lib/api-client";
import {
  AnalyticsConfig,
  AnalyticsItem,
  PurchaseEvent,
} from "@/types/analytics";

declare global {
  interface FbqFunction {
    (...args: any[]): void;
    callMethod?: (...args: any[]) => void;
    queue?: any[];
    push?: any[];
    pixelId?: string;
    version?: string;
  }

  interface ClarityFunction {
    (...args: any[]): void;
    q?: any[];
  }

  // Use interface merging instead of redeclaring Window
  interface Window {
    fbq: FbqFunction;
    clarity: ClarityFunction;
    gtag: (...args: any[]) => void;
    _fbq?: any;
    _fbqLoaded?: boolean;
    fbqInstance?: string;
  }
}

// Extend Window interface for dataLayer separately
// This avoids conflicts with @next/third-parties types


class AnalyticsService {
  private config: AnalyticsConfig | null = null;
  private initialized = false;
  private eventQueue: { name: string; params?: any; items?: any[] }[] = [];
  private isDevelopment = process.env.NODE_ENV === "development";
  private storeSlug: string | null = null;
  private loadedScripts: Set<string> = new Set();
  private metaPixelInitialized = false;

  /**
   * Initialize the analytics service with store configuration
   */
  async initialize(storeId: string): Promise<AnalyticsConfig | null> {
    try {
      this.storeSlug = storeId;

      const response = await apiClient.get(`/storefront/analytics`, {});
      const result = response.data;

      if (result && result.data) {
        this.config = result.data;
        this.initialized = true;

        // Only inject Clarity and Meta Pixel (GA4/GTM handled by @next/third-parties)
        await this.injectNonGTMScripts();

        // Process queued events
        this.processQueue();

        return this.config;
      }
      
      return null;
    } catch (error) {
      if (this.isDevelopment) {
        console.warn("[Analytics] Failed to initialize:", error);
      }
      return null;
    }
  }

  /**
   * Inject non-GTM analytics scripts (Clarity and Meta Pixel only)
   */
  private async injectNonGTMScripts(): Promise<void> {
    if (!this.config) return;

    const promises: Promise<void>[] = [];

    // Microsoft Clarity
    if (
      this.config.enableMicrosoftClarity &&
      this.config.microsoftClarityProjectId
    ) {
      promises.push(this.injectClarity(this.config.microsoftClarityProjectId));
    }

    // Meta Pixel - Load LAST to avoid conflicts
    if (this.config.enableMetaPixel && this.config.metaPixelId) {
      // Wait for other scripts to load first
      await new Promise((resolve) => setTimeout(resolve, 200));
      promises.push(this.injectMetaPixel(this.config.metaPixelId));
    }

    await Promise.all(promises);
  }

  /**
   * Inject Microsoft Clarity
   */
  private injectClarity(projectId: string): Promise<void> {
    return new Promise((resolve) => {
      if (!projectId) {
        console.warn("[Analytics] Invalid Clarity ID, skipping injection");
        resolve();
        return;
      }

      const scriptId = `clarity-${projectId}`;
      if (this.loadedScripts.has(scriptId)) {
        resolve();
        return;
      }

      if (
        document.querySelector(
          `script[src*="clarity.microsoft.com/tag/${projectId}"]`,
        )
      ) {
        this.loadedScripts.add(scriptId);
        resolve();
        return;
      }

      window.clarity =
        window.clarity ||
        function (...args: any[]) {
          (window.clarity.q = window.clarity.q || []).push(args);
        };

      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.clarity.ms/tag/${projectId}`;
      script.onload = () => {
        this.loadedScripts.add(scriptId);
        resolve();
      };
      script.onerror = () => {
        console.error("[Analytics] Failed to load Clarity:", projectId);
        resolve();
      };
      document.head.appendChild(script);
    });
  }

  /**
   * Inject Meta Pixel - COMPLETE FIX for duplicate pixel ID
   */
  private injectMetaPixel(pixelId: string): Promise<void> {
    return new Promise((resolve) => {
      if (!pixelId) {
        resolve();
        return;
      }

      const scriptId = `meta-${pixelId}`;

      // 1. Guard against React Strict Mode and existing instances
      if (
        this.metaPixelInitialized ||
        this.loadedScripts.has(scriptId) ||
        (typeof window !== "undefined" && (window as any).fbq) ||
        document.getElementById("meta-pixel-script")
      ) {
        this.metaPixelInitialized = true;
        this.loadedScripts.add(scriptId);
        resolve();
        return;
      }

      const win = window as any;
      // 2. Safely initialize the fbq queue WITHOUT injecting a script tag yet
      if (!win.fbq) {
        const n = (win.fbq = function (...args: any[]) {
          n.callMethod ? n.callMethod.apply(n, args) : n.queue.push(args);
        }) as any;

        if (!win._fbq) win._fbq = n;
        n.push = n;
        n.loaded = !0;
        n.version = "2.0";
        n.queue = [];
      }

      // Initialize the specific Pixel ID
      win.fbq("init", pixelId);

      // 3. Final Guard: Check the DOM for ANY existing fbevents.js scripts
      if (document.querySelector('script[src*="fbevents.js"]')) {
        console.warn(
          "[Analytics] Meta script found in DOM from another source. Hooking into existing script.",
        );
        this.metaPixelInitialized = true;
        this.loadedScripts.add(scriptId);
        resolve();
        return;
      }

      // 4. Inject the script strictly ONCE
      const script = document.createElement("script");
      script.id = "meta-pixel-script";
      script.async = true;
      script.src = "https://connect.facebook.net/en_US/fbevents.js";

      script.onload = () => {
        this.metaPixelInitialized = true;
        this.loadedScripts.add(scriptId);
        resolve();
      };

      script.onerror = () => {
        console.error("[Analytics] Failed to load Meta Pixel script");
        this.metaPixelInitialized = true;
        this.loadedScripts.add(scriptId);
        resolve();
      };

      document.head.appendChild(script);
    });
  }

  /**
   * Process queued events after initialization
   */
  private processQueue(): void {
    while (this.eventQueue.length > 0) {
      const event = this.eventQueue.shift();
      if (event) {
        this.trackEvent(event.name, event.params, event.items);
      }
    }
  }

  /**
   * Track an event across all enabled providers
   */
  private trackEvent(
    name: string,
    params?: Record<string, any>,
    items?: AnalyticsItem[],
  ): void {
    if (!this.initialized) {
      this.eventQueue.push({ name, params, items });
      return;
    }

    if (!this.config) return;

    // GA4 - uses window.gtag (provided by @next/third-parties)
    if (
      this.config.enableGoogleAnalytics &&
      this.config.googleAnalyticsMeasurementId
    ) {
      this.trackGA4(name, params, items);
    }

    // GTM - uses window.dataLayer (provided by @next/third-parties)
    if (
      this.config.enableGoogleTagManager &&
      this.config.googleTagManagerContainerId
    ) {
      this.trackGTM(name, params, items);
    }

    // Meta Pixel
    if (this.config.enableMetaPixel && this.config.metaPixelId) {
      this.trackMetaPixel(name, params, items);
    }
  }

  /**
   * Track with GA4
   */
  private trackGA4(
    name: string,
    params?: Record<string, any>,
    items?: AnalyticsItem[],
  ): void {
    if (typeof window.gtag !== "function") return;

    try {
      if (items && items.length > 0) {
        window.gtag("event", name, {
          ...params,
          items: items.map((item) => ({
            item_id: item.id,
            item_name: item.name,
            item_category: item.category,
            item_brand: item.brand,
            price: item.price,
            quantity: item.quantity,
            item_variant: item.variant,
          })),
        });
      } else {
        window.gtag("event", name, params || {});
      }
    } catch (error) {
      if (this.isDevelopment) {
        console.error("[Analytics] GA4 error:", error);
      }
    }
  }

  /**
   * Track with GTM dataLayer
   */
  private trackGTM(
    name: string,
    params?: Record<string, any>,
    items?: AnalyticsItem[],
  ): void {
    if (!window.dataLayer) return;

    try {
      const eventData: any = {
        event: name,
        ...params,
      };

      if (items && items.length > 0) {
        eventData.ecommerce = {
          items: items.map((item) => ({
            item_id: item.id,
            item_name: item.name,
            item_category: item.category,
            item_brand: item.brand,
            price: item.price,
            quantity: item.quantity,
            item_variant: item.variant,
          })),
        };
      }

      window.dataLayer.push(eventData);
    } catch (error) {
      if (this.isDevelopment) {
        console.error("[Analytics] GTM error:", error);
      }
    }
  }

  /**
   * Track with Meta Pixel
   */
  private trackMetaPixel(
    name: string,
    params?: Record<string, any>,
    items?: AnalyticsItem[],
  ): void {
    if (!window.fbq || typeof window.fbq !== "function") {
      if (this.isDevelopment) {
        console.warn("[Analytics] fbq not available, event not tracked:", name);
      }
      return;
    }

    try {
      const metaEventMap: Record<string, string> = {
        view_item: "ViewContent",
        view_item_list: "ViewContent",
        add_to_cart: "AddToCart",
        remove_from_cart: "RemoveFromCart",
        add_to_wishlist: "AddToWishlist",
        begin_checkout: "InitiateCheckout",
        add_shipping_info: "AddShippingInfo",
        add_payment_info: "AddPaymentInfo",
        purchase: "Purchase",
        search: "Search",
        contact: "Contact",
        newsletter: "Subscribe",
        login: "CompleteRegistration",
        register: "CompleteRegistration",
      };

      const metaEvent = metaEventMap[name] || "CustomEvent";

      if (name === "purchase" && params) {
        window.fbq("track", metaEvent, {
          value: params.value,
          currency: params.currency || "INR",
          content_ids: items?.map((i) => i.id) || [],
          content_name: items?.[0]?.name || "",
          content_type: "product",
          order_id: params.transaction_id,
        });
      } else if (items && items.length > 0) {
        const contentIds = items.map((i) => i.id);
        const contentName = items.map((i) => i.name).join(", ");

        window.fbq("track", metaEvent, {
          content_ids: contentIds,
          content_name: contentName,
          content_type: "product",
          ...params,
        });
      } else {
        window.fbq("track", metaEvent, params || {});
      }
    } catch (error) {
      if (this.isDevelopment) {
        console.error("[Analytics] Meta Pixel error:", error);
      }
    }
  }

  // ==========================================
  // PUBLIC API METHODS
  // ==========================================

  isInitialized(): boolean {
    return this.initialized;
  }

  getConfig(): AnalyticsConfig | null {
    return this.config;
  }

  trackPageView(title?: string, location?: string): void {
    this.trackEvent("page_view", {
      page_title: title || document.title,
      page_location: location || window.location.href,
    });
  }

  trackProductView(product: AnalyticsItem): void {
    this.trackEvent(
      "view_item",
      {
        currency: "INR",
        value: product.price,
      },
      [product],
    );
  }

  trackCategoryView(category: string, products: AnalyticsItem[]): void {
    this.trackEvent(
      "view_item_list",
      {
        item_list_name: category,
      },
      products,
    );
  }

  trackSearch(searchTerm: string, results?: AnalyticsItem[]): void {
    this.trackEvent(
      "search",
      {
        search_term: searchTerm,
        ...(results ? { results: results.length } : {}),
      },
      results,
    );
  }

  trackLogin(method?: string): void {
    this.trackEvent("login", { method });
  }

  trackRegister(method?: string): void {
    this.trackEvent("register", { method });
  }

  trackWishlist(product: AnalyticsItem, action: "add" | "remove"): void {
    this.trackEvent(
      action === "add" ? "add_to_wishlist" : "remove_from_wishlist",
      {},
      [product],
    );
  }

  trackAddToCart(product: AnalyticsItem): void {
    this.trackEvent(
      "add_to_cart",
      {
        currency: "INR",
        value: product.price! * (product.quantity || 1),
      },
      [product],
    );
  }

  trackRemoveFromCart(product: AnalyticsItem): void {
    this.trackEvent(
      "remove_from_cart",
      {
        currency: "INR",
        value: product.price! * (product.quantity || 1),
      },
      [product],
    );
  }

  trackViewCart(items: AnalyticsItem[], total: number): void {
    this.trackEvent(
      "view_cart",
      {
        currency: "INR",
        value: total,
      },
      items,
    );
  }

  trackBeginCheckout(items: AnalyticsItem[], total: number): void {
    this.trackEvent(
      "begin_checkout",
      {
        currency: "INR",
        value: total,
      },
      items,
    );
  }

  trackAddShipping(method?: string): void {
    this.trackEvent("add_shipping_info", { shipping_method: method });
  }

  trackAddPayment(method?: string): void {
    this.trackEvent("add_payment_info", { payment_method: method });
  }

  trackPurchase(event: PurchaseEvent): void {
    this.trackEvent("purchase", event.params, event.items);
  }

  trackRefund(orderId: string, amount: number, reason?: string): void {
    this.trackEvent("refund", {
      transaction_id: orderId,
      value: amount,
      reason,
    });
  }

  trackOrderCancelled(orderId: string, reason?: string): void {
    this.trackEvent("order_cancelled", {
      order_id: orderId,
      reason,
    });
  }

  trackContact(): void {
    this.trackEvent("contact");
  }

  trackNewsletter(): void {
    this.trackEvent("newsletter");
  }

  trackCustomEvent(name: string, params?: Record<string, any>): void {
    this.trackEvent(name, params);
  }

  setUserId(userId: string): void {
    if (!this.initialized || !this.config) return;

    if (
      this.config.enableGoogleAnalytics &&
      typeof window.gtag === "function"
    ) {
      window.gtag("set", { user_id: userId });
    }

    if (this.config.enableGoogleTagManager && window.dataLayer) {
      window.dataLayer.push({ user_id: userId });
    }

    if (
      this.config.enableMicrosoftClarity &&
      typeof window.clarity === "function"
    ) {
      window.clarity("identify", userId);
    }
  }

  async trackServerPurchase(event: PurchaseEvent): Promise<void> {
    try {
      await apiClient.post("/analytics/server/purchase", {
        ...event,
        storeSlug: this.storeSlug,
      });
    } catch (error) {
      console.error("[Analytics] Failed to track server-side purchase:", error);
    }
  }
}

export const analytics = new AnalyticsService();