// src/components/cart/CartDrawer.tsx

"use client";

import React from "react";
import { X, ShoppingBag, ArrowRight } from "lucide-react";
import { useUIStore } from "@/store/useUIStore";
import { useCartStore } from "@/store/useCartStore";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useAuthStore } from "@/store/useAuthStore";
import { OtpModal } from "@/components/auth/OtpModal";
import { useRouter } from "next/navigation";
import { resolveFirstProductImage } from "@/utils/media-normalization"; 

export function CartDrawer() {
  const { isCartOpen, closeCart } = useUIStore();
  const { items, removeItem, updateQuantity } = useCartStore();

  // 🔥 DYNAMIC BASE PRICE SUBTOTAL CALCULATION WITH .toFixed(2)
  const cartTotal = items.reduce(
    (total, item) => {
      const enteredPrice = item.price || 0;
      const gstPercentage = Number((item as any).gstPercentage) || 0;
      const isGstInclusive = (item as any).isGstInclusive ?? true;

      // 🔥 EXACT MATH: Calculate Base Price
      const basePrice = isGstInclusive 
        ? enteredPrice - (enteredPrice * (gstPercentage / 100)) 
        : enteredPrice;

      return total + Number(basePrice.toFixed(2)) * item.quantity;
    },
    0
  );

  // Formatted subtotal using Intl.NumberFormat for clean currency display
  const formattedSubtotal = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(cartTotal);

  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const [isOtpOpen, setIsOtpOpen] = useState(false);

  return (
    <>
      {/* Background Overlay */}
      <div
        className={`fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm transition-opacity duration-300 ${
          isCartOpen ? "opacity-100 visible" : "opacity-0 invisible"
        }`}
        onClick={closeCart}
      />

      {/* Right Drawer */}
      <div
        className={`fixed inset-y-0 right-0 z-[70] w-full max-w-[420px] bg-white shadow-2xl transition-transform duration-300 ease-in-out transform flex flex-col ${
          isCartOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <h2 className="text-xl font-black text-gray-800 flex items-center gap-2">
            <ShoppingBag size={20} /> Your Cart
          </h2>
          <button
            onClick={closeCart}
            className="p-2 text-gray-400 hover:bg-gray-100 rounded-full transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 scrollbar-hide">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-500">
              <ShoppingBag size={48} className="mb-4 text-gray-300" />
              <p className="font-semibold text-gray-900">Your cart is empty</p>
              <p className="text-sm mt-1">
                Looks like you haven't added anything yet.
              </p>
              <Button onClick={closeCart} className="mt-6" variant="outline">
                Continue Shopping
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {items.map((item) => {
                const staticImageUrl =
                  resolveFirstProductImage(
                    Array.isArray(item.image) ? item.image : [item.image],
                  ) || "/placeholder-product.png";

                // 🔥 Dynamic individual item price calculation
                const enteredPrice = item.price || 0;
                const gstPercentage = Number((item as any).gstPercentage) || 0;
                const isGstInclusive = (item as any).isGstInclusive ?? true;
          
                // 🔥 EXACT MATH: Calculate Base Price
                const basePrice = isGstInclusive 
                  ? enteredPrice - (enteredPrice * (gstPercentage / 100)) 
                  : enteredPrice;

                // 🔥 Formatted base price using Intl.NumberFormat
                const formattedBasePrice = new Intl.NumberFormat("en-IN", {
                  style: "currency",
                  currency: "INR",
                  maximumFractionDigits: 0,
                }).format(basePrice);

                return (
                  <div
                    key={`${item.productId}-${item.variantId}`}
                    className="flex gap-4 border-b border-gray-50 pb-4"
                  >
                    <div className="relative w-20 h-20 bg-gray-100 rounded-lg overflow-hidden shrink-0">
                      <Image
                        src={staticImageUrl}
                        alt={item.name}
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    </div>
                    <div className="flex-1 flex flex-col justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-gray-900 line-clamp-2">
                          {item.name}
                        </h3>
                        <p className="text-[#009688] font-bold mt-1">
                          {formattedBasePrice}
                        </p>
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <div className="flex items-center border rounded-md">
                          <button
                            onClick={() =>
                              item.quantity > 1
                                ? updateQuantity(
                                    item.productId,
                                    item.quantity - 1,
                                    item.variantId,
                                  )
                                : removeItem(item.productId, item.variantId)
                            }
                            className="px-2.5 py-1 text-gray-500 hover:bg-gray-50"
                          >
                            -
                          </button>
                          <span className="text-sm font-bold px-2">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() =>
                              updateQuantity(
                                item.productId,
                                item.quantity + 1,
                                item.variantId,
                              )
                            }
                            className="px-2.5 py-1 text-gray-500 hover:bg-gray-50"
                          >
                            +
                          </button>
                        </div>
                        <button
                          onClick={() =>
                            removeItem(item.productId, item.variantId)
                          }
                          className="text-xs text-red-500 font-semibold hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        {items.length > 0 && (
          <div className="p-5 bg-white border-t border-gray-100 shadow-[0_-4px_15px_-5px_rgba(0,0,0,0.05)]">
            <div className="flex justify-between items-center mb-4">
              <span className="text-gray-500 font-medium">Subtotal</span>
              <span className="text-xl font-black text-gray-900">
                {formattedSubtotal}
              </span>
            </div>

            {!user && (
              <p className="mb-3 text-center text-sm font-medium text-gray-500">
                Login to continue checkout
              </p>
            )}

            <Button
              onClick={() => {
                if (!user) {
                  setIsOtpOpen(true);
                  return;
                }

                closeCart();
                router.push("/checkout");
              }}
              className="w-full bg-[#009688] hover:bg-[#007A6E] h-14 text-lg font-bold rounded-xl shadow-lg shadow-[#009688]/20 text-white transition-all flex items-center justify-center gap-2"
            >
              PROCEED TO CHECKOUT <ArrowRight size={20} />
            </Button>
          </div>
        )}
      </div>

      <OtpModal
        isOpen={isOtpOpen}
        onClose={() => setIsOtpOpen(false)}
        onSuccess={() => {
          setIsOtpOpen(false);
          closeCart();
          router.push("/checkout");
        }}
      />
    </>
  );
}