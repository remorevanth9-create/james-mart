import React, { useEffect, useState } from 'react';
import { X, Minus, Plus, Store, Truck, ShoppingBag, AlertCircle, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  CartItem,
  CustomerProfile,
  FulfillmentType,
  MobileCustomerSession,
  StorePublicConfig,
} from '../types';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  onIncrement: (productId: string) => void;
  onDecrement: (productId: string) => void;
  onClearCart: () => void;
  user: User | null;
  mobileSession?: MobileCustomerSession | null;
  customerProfile: CustomerProfile | null;
  onOpenAuth: () => void;
  storeConfig: StorePublicConfig | null;
  onPlaceOrder: (payload: {
    customerName: string;
    customerPhone: string;
    fulfillmentType: FulfillmentType;
    deliveryAddress: string;
    notes: string;
  }) => Promise<void>;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  cart,
  onIncrement,
  onDecrement,
  onClearCart,
  user,
  mobileSession,
  customerProfile,
  onOpenAuth,
  storeConfig,
  onPlaceOrder,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('pickup');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [syncedUid, setSyncedUid] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeSessionUid = user?.uid ?? mobileSession?.uid ?? null;
  const isLoggedIn = Boolean(activeSessionUid);

  useEffect(() => {
    if (!activeSessionUid) {
      if (syncedUid !== null) {
        setSyncedUid(null);
        setCustomerName('');
        setCustomerPhone('');
        setDeliveryAddress('');
        setNotes('');
      }
      return;
    }

    const isNewUser = syncedUid !== activeSessionUid;
    if (isNewUser) {
      setSyncedUid(activeSessionUid);
    }

    if (user && customerProfile) {
      if (isNewUser || !customerName) setCustomerName(customerProfile.name);
      if (isNewUser || !customerPhone) setCustomerPhone(customerProfile.phone);
      if (isNewUser || !deliveryAddress) {
        const fullAddr = customerProfile.shopOrLandmark
          ? `${customerProfile.shopOrLandmark}, ${customerProfile.address}`
          : customerProfile.address;
        setDeliveryAddress(fullAddr);
      }
    } else if (!user && mobileSession) {
      if (isNewUser || !customerName) setCustomerName(mobileSession.name);
      if (isNewUser || !customerPhone) setCustomerPhone(mobileSession.phone);
      if (isNewUser || !deliveryAddress) {
        const fullAddr = mobileSession.shopOrLandmark
          ? `${mobileSession.shopOrLandmark}, ${mobileSession.address}`
          : mobileSession.address;
        setDeliveryAddress(fullAddr);
      }
    } else if (user && isNewUser) {
      setCustomerName(user.displayName || '');
      setCustomerPhone(user.phoneNumber || '');
      setDeliveryAddress('');
    }
  }, [activeSessionUid, user, mobileSession, customerProfile, syncedUid, customerName, customerPhone, deliveryAddress]);

  if (!isOpen) return null;

  const formatMoney = (amount: number) =>
    Number.isInteger(amount) ? amount.toFixed(0) : amount.toFixed(2);

  const subtotal = Math.round(
    cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0) * 100
  ) / 100;
  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const rawTaxRate = Number(storeConfig?.deliveryTaxPercent ?? 0);
  const configuredDeliveryTaxPercent = Number.isFinite(rawTaxRate)
    ? Math.max(0, Math.min(50, Math.round(rawTaxRate * 100) / 100))
    : 0;
  const appliedTaxPercent = fulfillmentType === 'delivery' ? configuredDeliveryTaxPercent : 0;
  const deliveryTaxAmount =
    fulfillmentType === 'delivery'
      ? Math.round(subtotal * (appliedTaxPercent / 100) * 100) / 100
      : 0;
  const grandTotal = Math.round((subtotal + deliveryTaxAmount) * 100) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!isLoggedIn) {
      setErrorMsg('Please login with your mobile number first to book your order.');
      return;
    }
    setIsSubmitting(true);
    try {
      await onPlaceOrder({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        fulfillmentType,
        deliveryAddress: deliveryAddress.trim(),
        notes: notes.trim(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not place order. Please check your details.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div
        className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl border-l border-[#E5E7E1]"
        role="dialog"
        aria-modal="true"
        aria-label="Your Grocery Basket"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5E7E1] flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#11181C]">Your Basket</h2>
            <p className="text-xs text-[#6B7280] tabular-nums">
              {totalItems} {totalItems === 1 ? 'item' : 'items'} · Subtotal ₹{subtotal.toFixed(0)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {cart.length > 0 ? (
              <button
                type="button"
                onClick={onClearCart}
                className="text-xs font-medium text-[#6B7280] hover:text-[#B91C1C] px-2 py-1 cursor-pointer"
              >
                Clear
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close basket"
              className="p-2 rounded-lg text-[#4B5563] hover:bg-[#F3F4F1] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {cart.length === 0 ? (
            <div className="py-16 text-center">
              <ShoppingBag className="w-10 h-10 text-[#9CA3AF] mx-auto mb-3" />
              <p className="text-base font-semibold text-[#11181C]">Your basket is empty</p>
              <p className="mt-1 text-sm text-[#6B7280]">
                Add fresh groceries from the shelves to book your order.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-[#0C831F] rounded-lg hover:bg-[#096B19] transition-colors cursor-pointer"
              >
                Browse Groceries
              </button>
            </div>
          ) : (
            <>
              {/* Itemized List */}
              <div className="divide-y divide-[#F0F1EC] border border-[#E5E7E1] rounded-xl bg-[#FAFAF8]">
                {cart.map(({ product, quantity }) => (
                  <div key={product.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#11181C] truncate">{product.name}</p>
                      <p className="text-xs text-[#6B7280] tabular-nums">
                        {product.unit} · ₹{Number.isInteger(product.price) ? product.price.toFixed(0) : product.price.toFixed(2)} each · {product.stock} left
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="inline-flex items-center bg-[#0C831F] text-white rounded-lg overflow-hidden">
                        <button
                          type="button"
                          onClick={() => onDecrement(product.id)}
                          aria-label={`Remove one ${product.name}`}
                          className="w-7 h-7 flex items-center justify-center hover:bg-[#096B19] cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center text-xs font-bold font-mono tabular-nums">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          disabled={quantity >= product.stock}
                          onClick={() => onIncrement(product.id)}
                          aria-label={`Add one ${product.name}`}
                          className="w-7 h-7 flex items-center justify-center hover:bg-[#096B19] disabled:opacity-45 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="w-16 text-right text-sm font-bold text-[#11181C] font-mono tabular-nums">
                        ₹{Number.isInteger(product.price * quantity) ? (product.price * quantity).toFixed(0) : (product.price * quantity).toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Auth Check */}
              {!isLoggedIn ? (
                <div className="p-4 rounded-xl border border-[#E5E7E1] bg-[#F3F4F1] space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#11181C]">
                    <ShieldCheck className="w-4 h-4 text-[#0C831F]" />
                    <span>Login with Mobile Number</span>
                  </div>
                  <p className="text-xs text-[#4B5563] leading-relaxed">
                    Enter your mobile number and delivery details (no OTP required) to book orders and track live updates.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#11181C] rounded-xl hover:bg-[#1F2937] transition-colors cursor-pointer"
                  >
                    Login with Mobile Number
                  </button>
                </div>
              ) : null}

              {/* Checkout Form */}
              <form id="checkout-form" onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-2">
                    How would you like to get your order?
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setFulfillmentType('pickup')}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        fulfillmentType === 'pickup'
                          ? 'border-[#0C831F] bg-[#F0F9F1] text-[#11181C]'
                          : 'border-[#E5E7E1] bg-white text-[#4B5563] hover:bg-[#FAFAF8]'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <Store className="w-4 h-4 text-[#0C831F]" />
                        <span>Shop Pickup</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#6B7280]">Collect when ready · ₹0 tax</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFulfillmentType('delivery')}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        fulfillmentType === 'delivery'
                          ? 'border-[#0C831F] bg-[#F0F9F1] text-[#11181C]'
                          : 'border-[#E5E7E1] bg-white text-[#4B5563] hover:bg-[#FAFAF8]'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <Truck className="w-4 h-4 text-[#0C831F]" />
                        <span>Door Delivery</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#6B7280]">
                        {configuredDeliveryTaxPercent > 0
                          ? `Delivered · +${configuredDeliveryTaxPercent}% tax`
                          : 'Delivered to door'}
                      </p>
                    </button>
                  </div>
                  {fulfillmentType === 'pickup' && storeConfig?.pickupAddress ? (
                    <p className="mt-2 text-xs text-[#4B5563]">
                      Pickup at: <span className="font-medium text-[#11181C]">{storeConfig.pickupAddress}</span>
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="cust-name" className="block text-xs font-semibold text-[#374151] mb-1">
                    Your Name
                  </label>
                  <input
                    id="cust-name"
                    type="text"
                    required
                    maxLength={100}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                  />
                </div>

                <div>
                  <label htmlFor="cust-phone" className="block text-xs font-semibold text-[#374151] mb-1">
                    Mobile Number
                  </label>
                  <input
                    id="cust-phone"
                    type="tel"
                    required
                    minLength={6}
                    maxLength={24}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="For pickup or delivery updates"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                  />
                </div>

                {fulfillmentType === 'delivery' ? (
                  <div>
                    <label htmlFor="cust-addr" className="block text-xs font-semibold text-[#374151] mb-1">
                      Delivery Address
                    </label>
                    <textarea
                      id="cust-addr"
                      required
                      minLength={5}
                      maxLength={300}
                      rows={2}
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="House/Flat no., street, landmark"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                    />
                  </div>
                ) : null}

                <div>
                  <label htmlFor="cust-notes" className="block text-xs font-semibold text-[#374151] mb-1">
                    Note for Shopkeeper (optional)
                  </label>
                  <input
                    id="cust-notes"
                    type="text"
                    maxLength={300}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., Prefer ripe avocados, call before coming"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                  />
                </div>
              </form>

              {errorMsg ? (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2 text-xs text-[#991B1B]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* Footer CTA */}
        {cart.length > 0 ? (
          <div className="p-5 border-t border-[#E5E7E1] bg-white space-y-2.5">
            <div className="space-y-1 text-xs text-[#4B5563]">
              <div className="flex items-center justify-between">
                <span>Items Subtotal</span>
                <span className="font-mono tabular-nums font-medium text-[#11181C]">
                  ₹{formatMoney(subtotal)}
                </span>
              </div>
              {fulfillmentType === 'delivery' ? (
                <div className="flex items-center justify-between">
                  <span>
                    Door Delivery Tax ({appliedTaxPercent}%)
                  </span>
                  <span className="font-mono tabular-nums font-medium text-[#11181C]">
                    {deliveryTaxAmount > 0 ? `+₹${formatMoney(deliveryTaxAmount)}` : '₹0'}
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <span>Shop Pickup Tax</span>
                  <span className="font-mono tabular-nums font-medium text-[#0C831F]">₹0</span>
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-[#F0F1EC] flex items-center justify-between text-sm">
              <span className="font-semibold text-[#11181C]">
                Total ({fulfillmentType === 'delivery' ? 'Pay on delivery' : 'Pay at shop'})
              </span>
              <span className="text-lg font-bold text-[#11181C] font-mono tabular-nums">
                ₹{formatMoney(grandTotal)}
              </span>
            </div>
            <button
              type="submit"
              form="checkout-form"
              disabled={isSubmitting || !isLoggedIn}
              className="w-full py-3 px-4 text-sm font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {isSubmitting ? 'Placing Order...' : `Book Order · ₹${formatMoney(grandTotal)}`}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
