import React, { useEffect, useState } from 'react';
import { Minus, Plus, Package } from 'lucide-react';
import { CATEGORY_IMAGES, type Product } from '../types';

interface ProductCardProps {
  product: Product;
  customImageSrc?: string;
  cartQuantity: number;
  onAdd: (product: Product) => void;
  onIncrement: (product: Product) => void;
  onDecrement: (product: Product) => void;
  isShopOpen: boolean;
}

function formatRupee(amount: number): string {
  return Number.isInteger(amount) ? amount.toFixed(0) : amount.toFixed(2);
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  customImageSrc,
  cartQuantity,
  onAdd,
  onIncrement,
  onDecrement,
  isShopOpen,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [customImageSrc, product.imageUrl]);

  const src = (!imgFailed && (customImageSrc || product.imageUrl)) || CATEGORY_IMAGES[product.imageKey];
  const isOutOfStock = product.stock <= 0;
  const isMaxReached = cartQuantity >= product.stock;
  const hasDiscount = typeof product.mrp === 'number' && product.mrp > product.price;
  const savings = hasDiscount && product.mrp !== undefined ? product.mrp - product.price : 0;
  const inCart = cartQuantity > 0;

  return (
    <article
      className={`group rounded-2xl overflow-hidden flex flex-col border transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md ${
        inCart
          ? 'bg-[#F8FDF8] border-[#0C831F]/60 shadow-xs'
          : 'bg-white border-[#E4E9DF]'
      }`}
    >
      <div className="relative aspect-[4/3] w-full bg-[#F3F5F0] overflow-hidden">
        {!imgFailed ? (
          <img
            src={src}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03] ${
              isOutOfStock ? 'opacity-45 grayscale' : ''
            }`}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-[#F3F5F0] text-[#6B7280] p-4 text-center">
            <Package className="w-7 h-7 mb-1.5 opacity-60" />
            <span className="text-xs font-medium line-clamp-2">{product.name}</span>
          </div>
        )}
      </div>

      <div className="p-4 flex flex-col flex-1 justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-xs text-[#6B7280] truncate">
            <span className="truncate">{product.category}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0 font-semibold text-[#1E293B]">{product.unit}</span>
          </div>

          <h3 className="mt-1 text-[15px] font-bold text-[#11181C] leading-snug line-clamp-2">
            {product.name}
          </h3>

          {product.description ? (
            <p className="mt-1 text-xs text-[#64748B] line-clamp-1">{product.description}</p>
          ) : null}
        </div>

        <div className="pt-2.5 border-t border-[#EEF2EA] flex items-end justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="text-base font-extrabold text-[#11181C] font-mono tabular-nums">
                ₹{formatRupee(product.price)}
              </span>
              {hasDiscount && product.mrp !== undefined ? (
                <>
                  <span className="text-xs text-[#94A3B8] line-through font-mono tabular-nums">
                    ₹{formatRupee(product.mrp)}
                  </span>
                  <span className="text-[11px] font-bold text-[#0C831F]">
                    Save ₹{formatRupee(savings)}
                  </span>
                </>
              ) : null}
            </div>
            <p
              className={`mt-0.5 text-[11px] font-semibold tabular-nums ${
                isOutOfStock
                  ? 'text-[#B91C1C]'
                  : product.stock <= 5
                    ? 'text-[#B45309]'
                    : 'text-[#0C831F]'
              }`}
            >
              {isOutOfStock
                ? 'Out of stock'
                : product.stock <= 5
                  ? `Only ${product.stock} left`
                  : `${product.stock} available`}
            </p>
          </div>

          {isOutOfStock ? (
            <button
              type="button"
              disabled
              className="px-3.5 py-2 text-xs font-semibold text-[#94A3B8] bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl cursor-not-allowed whitespace-nowrap shrink-0"
            >
              Sold Out
            </button>
          ) : !isShopOpen ? (
            <button
              type="button"
              disabled
              className="px-3 py-2 text-xs font-semibold text-[#64748B] bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl cursor-not-allowed whitespace-nowrap shrink-0"
            >
              Shop Closed
            </button>
          ) : cartQuantity === 0 ? (
            <button
              type="button"
              onClick={() => onAdd(product)}
              className="px-4 py-2 text-xs font-extrabold tracking-wide text-[#0C831F] bg-[#EAF8EC] border border-[#0C831F]/40 rounded-xl hover:bg-[#0C831F] hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0C831F]"
            >
              ADD
            </button>
          ) : (
            <div className="inline-flex items-center bg-[#0C831F] text-white rounded-xl overflow-hidden shrink-0 shadow-xs">
              <button
                type="button"
                aria-label={`Decrease ${product.name}`}
                onClick={() => onDecrement(product)}
                className="w-8 h-8 flex items-center justify-center hover:bg-[#096B19] transition-colors cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-7 text-center text-xs font-bold font-mono tabular-nums">
                {cartQuantity}
              </span>
              <button
                type="button"
                aria-label={`Increase ${product.name}`}
                disabled={isMaxReached}
                onClick={() => onIncrement(product)}
                className="w-8 h-8 flex items-center justify-center hover:bg-[#096B19] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
