// src/components/ui/ProductCard.tsx

"use client";

import React, { useState, useRef, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { Star } from "lucide-react";
import { AddToCartButton } from "@/components/product/AddToCartButton";
import { cn } from "@/lib/utils";
import { normalizeMediaCollection } from "@/utils/media-normalization";

interface ProductCardProps {
  product: {
    id: string;
    name: string;
    subtitle: string;
    slug: string;
    images: string[];
    rating?: number;
    reviewCount?: number;
    category?: { name: string } | string;
    variants: any[];
    isCodEnabled: boolean;
    gstPercentage?: number;
    isGstInclusive?: boolean;
  };
}

export default function ProductCard({ product }: ProductCardProps) {
  const [isHovered, setIsHovered] = useState(false);
  const [isTouching, setIsTouching] = useState(false);
  const [preventNavigation, setPreventNavigation] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const touchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const mediaContainerRef = useRef<HTMLAnchorElement>(null);

  // Clean up timeouts on unmount
  useEffect(() => {
    return () => {
      if (touchTimeoutRef.current) {
        clearTimeout(touchTimeoutRef.current);
      }
    };
  }, []);

  // 1. Derive base pricing entirely from variants
  const variants = product.variants || [];

  // Cheapest & Highest Variant
  const cheapestVariant =
    variants.length > 0
      ? variants.reduce(
          (prev, curr) => (prev.price < curr.price ? prev : curr),
          variants[0],
        )
      : null;

  const highestVariant =
    variants.length > 0
      ? variants.reduce(
          (prev, curr) => (prev.price > curr.price ? prev : curr),
          variants[0],
        )
      : null;

  // 🔥 DYNAMIC GST CALCULATION HELPERS
  const gstPercentage = Number(product.gstPercentage) || 0;
  const isGstInclusive = product.isGstInclusive ?? true;

  const getBasePrice = (variant: any) => {
    if (!variant) return 0;
    if (variant.basePrice !== undefined) return variant.basePrice;
    
    const price = Number(variant.price) || 0;
    const base = isGstInclusive ? price - (price * (gstPercentage / 100)) : price;
    return Math.round(base);
  };

  const getOldBasePrice = (variant: any) => {
    if (!variant || !variant.oldPrice) return null;
    if (variant.oldBasePrice !== undefined) return variant.oldBasePrice;
    
    const oldPrice = Number(variant.oldPrice);
    const base = isGstInclusive ? oldPrice - (oldPrice * (gstPercentage / 100)) : oldPrice;
    return Math.round(base);
  };

  // Calculate prices using the base price helpers
  const cheapestPrice = getBasePrice(cheapestVariant);
  const highestPrice = getBasePrice(highestVariant);
  const currentPrice = cheapestPrice;
  const oldPrice = getOldBasePrice(cheapestVariant);

  
  const discountPercent =
    oldPrice && oldPrice > currentPrice
      ? Math.round(((oldPrice - currentPrice) / oldPrice) * 100)
      : 0;

  // Logic for category name

  // Default to the first variant if available for the AddToCart payload
  const [selectedVariant] = useState(variants[0] || null);

  // Safely parse out raw media strings to extract dynamic paths
  let rawMediaArray: string[] = [];
  try {
    rawMediaArray = Array.isArray(product.images)
      ? product.images
      : typeof product.images === "string"
        ? JSON.parse(product.images)
        : [];
  } catch {
    rawMediaArray = [];
  }

  // Scan files for video extensions or native graphic interchange formats (GIFs)
  // 🔥 Normalize all media properly
  const normalizedMedia = normalizeMediaCollection(product.images);

  // First static image fallback
  const staticImage = normalizedMedia.find((m) => m.type === "image") || null;

  const staticImageUrl = staticImage?.url || "/placeholder-product.png";

  // Find first hoverable media
  const hoverVideo = normalizedMedia.find((m) => m.type === "video");

  const hoverGif = normalizedMedia.find((m) => m.type === "gif");

  const hasDynamicHoverMedia = !!(hoverVideo || hoverGif);

  // Play video helper
  const playVideo = () => {
    if (videoRef.current && hoverVideo) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {});
    }
  };

  // Pause and reset video helper
  const pauseAndResetVideo = () => {
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  };

  // Handle pointer enter (works for both mouse and touch)
  const handlePointerEnter = () => {
    if (!isTouching) {
      setIsHovered(true);
      requestAnimationFrame(() => {
        playVideo();
      });
    }
  };

  // Handle pointer leave (works for both mouse and touch)
  const handlePointerLeave = () => {
    if (!isTouching) {
      setIsHovered(false);
      pauseAndResetVideo();
    }
  };

  // Touch-specific handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    // Only handle if we have video media
    if (!hasDynamicHoverMedia || !hoverVideo) return;

    // Prevent immediate navigation
    e.preventDefault();

    // Set touching state
    setIsTouching(true);

    // Clear any existing timeout
    if (touchTimeoutRef.current) {
      clearTimeout(touchTimeoutRef.current);
    }

    // Use a small delay to differentiate between tap and hold
    touchTimeoutRef.current = setTimeout(() => {
      if (isTouching) {
        setPreventNavigation(true);
        setIsHovered(true);
        playVideo();
      }
    }, 200);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    // If user scrolls while touching, cancel the preview
    if (isTouching) {
      e.preventDefault();
      cancelTouchPreview();
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    // Clear the timeout
    if (touchTimeoutRef.current) {
      clearTimeout(touchTimeoutRef.current);
      touchTimeoutRef.current = null;
    }

    // If we were previewing, cancel it
    if (isTouching) {
      cancelTouchPreview();
    }

    // Reset states
    setIsTouching(false);
    setPreventNavigation(false);
  };

  const handleTouchCancel = () => {
    // Handle touch cancel (e.g., system interruption)
    if (touchTimeoutRef.current) {
      clearTimeout(touchTimeoutRef.current);
      touchTimeoutRef.current = null;
    }

    if (isTouching) {
      cancelTouchPreview();
    }

    setIsTouching(false);
    setPreventNavigation(false);
  };

  const cancelTouchPreview = () => {
    setIsHovered(false);
    pauseAndResetVideo();
  };

  // Handle click on the Link - only prevent if preview was active
  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (preventNavigation) {
      e.preventDefault();
    }
  };

  return (
    <article
      className={cn(
        "group relative flex flex-col h-full rounded-2xl border border-neutral-200",
        "bg-white overflow-hidden transition-all duration-300",
        "hover:shadow-lg hover:-translate-y-0.5",
        "focus-within:ring-2 focus-within:ring-black/10",
      )}
    >
      {/* IMAGE / VIDEO HOVER SECTION */}
      <Link
        href={`/product/${product.slug}`}
        onClick={handleLinkClick}
        className="relative block aspect-square bg-neutral-100 overflow-hidden"
        aria-label={product.name}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        ref={mediaContainerRef}
      >
        {/* 🔥 DYNAMIC HOVER CONDITIONAL RENDER */}
        {isHovered && hasDynamicHoverMedia ? (
          hoverVideo ? (
            <video
              ref={videoRef}
              src={hoverVideo.url}
              poster={hoverVideo.posterUrl || undefined}
              autoPlay // 🔥 Forces instantaneous playback upon hover attachment
              muted // 🔥 Required by browsers to permit programmatic autoplay execution
              loop // 🔥 Continuous seamless playback loop
              playsInline // 🔥 Prevents iOS Safari from snapping into fullscreen native players
              className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300 z-0"
            />
          ) : (
            <div className="absolute inset-0 w-full h-full z-0">
              <Image
                src={hoverGif!.url}
                alt={`${product.name} Preview`}
                fill
                className="object-cover"
                unoptimized // Keep animated frames moving, avoids Next.js static asset parsing freeze
              />
            </div>
          )
        ) : (
          /* DEFAULT RESOLVED STATIC FALLBACK */
          <Image
            src={staticImageUrl}
            alt={product.name}
            fill
            sizes="(max-width: 768px) 50vw, (max-width: 1200px) 33vw, 25vw"
            className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
            priority={false}
          />
        )}

        {discountPercent > 0 && (
          <span className="absolute top-2 left-2 z-10 rounded-md bg-red-600 text-white text-[10px] font-semibold px-2 py-1">
            {discountPercent}% OFF
          </span>
        )}
      </Link>

      {/* CONTENT SECTION */}
      <div className="flex flex-col flex-grow p-3 sm:p-4 z-10 bg-white">
        {/* Rating */}
        {product.rating && (
          <div className="flex items-center gap-1 mb-1 text-xs text-neutral-600">
            <Star className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" />
            <span className="font-medium">{product.rating.toFixed(1)}</span>
            {product.reviewCount && (
              <span className="text-neutral-400">({product.reviewCount})</span>
            )}
          </div>
        )}

        {/* Title */}
        <Link href={`/product/${product.slug}`}>
          <h3 className="text-sm sm:text-base font-medium text-neutral-900 leading-snug line-clamp-2 transition-colors duration-200 group-hover:text-neutral-700">
            {product.name}
          </h3>
        </Link>

        {/* Subtitle */}
        {/* Subtitle */}
        {product.subtitle && (
          <p className="text-[11px] sm:text-xs text-neutral-500 font-normal leading-relaxed mt-1 line-clamp-2 break-words">
            {product.subtitle}
          </p>
        )}

        <div className="flex-grow" />

        {/* Pricing (Derived strictly from Variants) */}
        <div className="mt-3 flex items-baseline gap-2 flex-wrap">
          {variants.length > 1 ? (
            <>
              <span className="text-base sm:text-lg font-semibold text-neutral-900">
                ₹{cheapestPrice.toLocaleString("en-IN")} - ₹
                {highestPrice.toLocaleString("en-IN")}
              </span>
            </>
          ) : (
            <>
              <span className="text-base sm:text-lg font-semibold text-neutral-900">
                ₹{cheapestPrice.toLocaleString("en-IN")}
              </span>

              {oldPrice && (
                <span className="text-xs sm:text-sm text-neutral-400 line-through">
                  ₹{oldPrice.toLocaleString("en-IN")}
                </span>
              )}
            </>
          )}
        </div>

        {/* CTA SECTION */}
        {/* CTA SECTION */}
        <div className="mt-3">
          <AddToCartButton
            product={{
              id: product.id,
              name: product.name,
              price: Number(cheapestVariant?.price || 0), // raw price
              images: product.images,
              variants: variants,
              isCodEnabled: product.isCodEnabled,
              // 🔥 YOU MUST PASS THESE TWO IN:
              gstPercentage: product.gstPercentage,
              isGstInclusive: product.isGstInclusive,
            }}
            variantId={selectedVariant?.id}
            stock={selectedVariant?.stock || 0}
          />
        </div>
      </div>
    </article>
  );
}
