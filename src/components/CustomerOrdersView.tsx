import React, { useEffect, useState } from 'react';
import {
  Clock,
  CheckCircle2,
  Store,
  Truck,
  PackageCheck,
  XCircle,
  ChevronDown,
  ChevronUp,
  MessageSquare,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  MobileCustomerSession,
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusPublic,
  StorePublicConfig,
} from '../types';
import { cancelOrderByCustomer, subscribeOrderItems } from '../services/storeService';

interface CustomerOrdersViewProps {
  user: User | null;
  mobileSession?: MobileCustomerSession | null;
  orders: Order[];
  mobileOrderStatuses?: OrderStatusPublic[];
  storeConfig: StorePublicConfig | null;
  onOpenAuth: () => void;
  onBrowseShop: () => void;
}

const STATUS_DETAILS: Record<
  OrderStatus,
  { label: string; description: string; toneClass: string; step: number }
> = {
  pending_approval: {
    label: 'Waiting for Shop Approval',
    description: 'Your order is placed. The shopkeeper will review and confirm shortly.',
    toneClass: 'text-[#B45309] bg-[#FEF3C7] border-[#FDE68A]',
    step: 1,
  },
  approved: {
    label: 'Approved & Packing',
    description: 'The shopkeeper approved your order and is packing your groceries.',
    toneClass: 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]',
    step: 2,
  },
  ready_pickup: {
    label: 'Ready — Please Collect at Shop',
    description: 'Your items are packed and waiting at the shop counter for collection.',
    toneClass: 'text-[#0C831F] bg-[#F0F9F1] border-[#BBF7D0]',
    step: 3,
  },
  out_for_delivery: {
    label: 'Approved — Shop Will Deliver',
    description: 'The shopkeeper will deliver your order to your address.',
    toneClass: 'text-[#0C831F] bg-[#F0F9F1] border-[#BBF7D0]',
    step: 3,
  },
  completed: {
    label: 'Completed',
    description: 'Order collected or delivered. Thank you for shopping with us!',
    toneClass: 'text-[#374151] bg-[#F3F4F1] border-[#E5E7E1]',
    step: 4,
  },
  cancelled: {
    label: 'Cancelled',
    description: 'This order was cancelled.',
    toneClass: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
    step: 0,
  },
};

const OrderCard: React.FC<{
  order: Order | OrderStatusPublic;
  storeConfig: StorePublicConfig | null;
  canLoadLineItems: boolean;
}> = ({ order, storeConfig, canLoadLineItems }) => {
  const [expanded, setExpanded] = useState(false);
  const [lineItems, setLineItems] = useState<OrderItem[]>([]);
  const [cancelling, setCancelling] = useState(false);
  const orderId = 'id' in order ? order.id : order.orderId;

  useEffect(() => {
    if (!expanded || !canLoadLineItems) return;
    const unsub = subscribeOrderItems(orderId, setLineItems);
    return () => unsub();
  }, [expanded, canLoadLineItems, orderId]);

  const info = STATUS_DETAILS[order.status];
  const isCancelled = order.status === 'cancelled';

  const step3Label =
    order.status === 'out_for_delivery' || order.fulfillmentType === 'delivery'
      ? 'Shop Delivering'
      : 'Ready to Collect';

  const handleCancel = async () => {
    if (!canLoadLineItems) return;
    setCancelling(true);
    try {
      await cancelOrderByCustomer(orderId);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <article className="bg-white border border-[#E5E7E1] rounded-xl p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#6B7280]">
            <span className="font-mono font-semibold text-[#11181C] tabular-nums">
              {order.orderNumber}
            </span>
            <span aria-hidden="true">·</span>
            <span>{order.fulfillmentType === 'pickup' ? 'Store Pickup' : 'Home Delivery'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {order.itemCount} {order.itemCount === 1 ? 'item' : 'items'}
            </span>
          </div>
          <p className="mt-1 text-base font-bold text-[#11181C]">{info.label}</p>
          <p className="mt-0.5 text-sm text-[#4B5563]">{info.description}</p>
        </div>

        <div className="text-right">
          <div className="text-lg font-bold text-[#11181C] font-mono tabular-nums">
            ₹{Number.isInteger(order.totalAmount) ? order.totalAmount.toFixed(0) : order.totalAmount.toFixed(2)}
          </div>
          {order.deliveryTaxAmount && order.deliveryTaxAmount > 0 ? (
            <p className="text-[11px] text-[#6B7280] tabular-nums">
              Incl. {order.deliveryTaxPercent ?? 0}% delivery tax (₹
              {Number.isInteger(order.deliveryTaxAmount)
                ? order.deliveryTaxAmount.toFixed(0)
                : order.deliveryTaxAmount.toFixed(2)}
              )
            </p>
          ) : null}
          <div
            className={`mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border ${info.toneClass}`}
          >
            {order.status === 'pending_approval' && <Clock className="w-3.5 h-3.5" />}
            {order.status === 'approved' && <CheckCircle2 className="w-3.5 h-3.5" />}
            {order.status === 'ready_pickup' && <Store className="w-3.5 h-3.5" />}
            {order.status === 'out_for_delivery' && <Truck className="w-3.5 h-3.5" />}
            {order.status === 'completed' && <PackageCheck className="w-3.5 h-3.5" />}
            {order.status === 'cancelled' && <XCircle className="w-3.5 h-3.5" />}
            <span>{info.label}</span>
          </div>
        </div>
      </div>

      {/* 4-Step Live Progress Bar */}
      {!isCancelled ? (
        <div className="grid grid-cols-4 gap-2 pt-1">
          {[
            { num: 1, title: 'Order Placed' },
            { num: 2, title: 'Approved' },
            { num: 3, title: step3Label },
            { num: 4, title: 'Completed' },
          ].map((s) => {
            const reached = info.step >= s.num;
            return (
              <div key={s.num} className="space-y-1.5">
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    reached ? 'bg-[#0C831F]' : 'bg-[#E5E7E1]'
                  }`}
                />
                <p
                  className={`text-[11px] font-medium truncate ${
                    reached ? 'text-[#11181C]' : 'text-[#9CA3AF]'
                  }`}
                >
                  {s.title}
                </p>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Shopkeeper Message */}
      {order.shopMessage ? (
        <div className="p-3 rounded-lg bg-[#F0F9F1] border border-[#BBF7D0] flex items-start gap-2.5">
          <MessageSquare className="w-4 h-4 text-[#0C831F] shrink-0 mt-0.5" />
          <div className="text-xs text-[#11181C]">
            <span className="font-semibold">Message from shop: </span>
            <span>{order.shopMessage}</span>
          </div>
        </div>
      ) : null}

      {order.status === 'ready_pickup' && storeConfig?.pickupAddress ? (
        <p className="text-xs text-[#4B5563]">
          Collect from: <span className="font-semibold text-[#11181C]">{storeConfig.pickupAddress}</span>
        </p>
      ) : null}

      {/* Summary & Expand Receipt */}
      <div className="pt-3 border-t border-[#F0F1EC] flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#4B5563] line-clamp-1 flex-1 min-w-[200px]">
          {order.itemsSummary}
        </p>
        <div className="flex items-center gap-3 shrink-0">
          {canLoadLineItems && order.status === 'pending_approval' ? (
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancel}
              className="text-xs font-semibold text-[#B91C1C] hover:underline disabled:opacity-50 cursor-pointer"
            >
              {cancelling ? 'Cancelling...' : 'Cancel Request'}
            </button>
          ) : null}
          {canLoadLineItems ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C831F] hover:underline cursor-pointer"
            >
              <span>{expanded ? 'Hide Items' : 'View Items'}</span>
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          ) : null}
        </div>
      </div>

      {expanded ? (
        <div className="pt-3 border-t border-[#F0F1EC] space-y-2">
          {lineItems.length === 0 ? (
            <p className="text-xs text-[#6B7280]">Loading order items...</p>
          ) : (
            <div className="divide-y divide-[#F0F1EC] text-xs">
              {lineItems.map((item) => (
                <div key={item.id} className="py-1.5 flex items-center justify-between">
                  <span className="text-[#11181C]">
                    {item.quantity} × {item.productName}{' '}
                    <span className="text-[#6B7280]">({item.unit})</span>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#11181C]">
                    ₹{Number.isInteger(item.lineTotal) ? item.lineTotal.toFixed(0) : item.lineTotal.toFixed(2)}
                  </span>
                </div>
              ))}
              {order.subtotalAmount !== undefined ? (
                <div className="pt-2 space-y-1 text-[#4B5563]">
                  <div className="flex items-center justify-between">
                    <span>Items Subtotal</span>
                    <span className="font-mono tabular-nums">
                      ₹{Number.isInteger(order.subtotalAmount) ? order.subtotalAmount.toFixed(0) : order.subtotalAmount.toFixed(2)}
                    </span>
                  </div>
                  {order.deliveryTaxAmount && order.deliveryTaxAmount > 0 ? (
                    <div className="flex items-center justify-between">
                      <span>Door Delivery Tax ({order.deliveryTaxPercent ?? 0}%)</span>
                      <span className="font-mono tabular-nums">
                        +₹{Number.isInteger(order.deliveryTaxAmount) ? order.deliveryTaxAmount.toFixed(0) : order.deliveryTaxAmount.toFixed(2)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between font-bold text-[#11181C] pt-1">
                    <span>Total Amount</span>
                    <span className="font-mono tabular-nums">
                      ₹{Number.isInteger(order.totalAmount) ? order.totalAmount.toFixed(0) : order.totalAmount.toFixed(2)}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </article>
  );
};

export const CustomerOrdersView: React.FC<CustomerOrdersViewProps> = ({
  user,
  mobileSession,
  orders,
  mobileOrderStatuses = [],
  storeConfig,
  onOpenAuth,
  onBrowseShop,
}) => {
  const isLoggedIn = Boolean(user || mobileSession);
  const displayedOrders: Array<Order | OrderStatusPublic> = user ? orders : mobileOrderStatuses;

  if (!isLoggedIn) {
    return (
      <section className="max-w-2xl mx-auto py-12 px-4 text-center">
        <div className="bg-white border border-[#E5E7E1] rounded-2xl p-8 space-y-4">
          <h2 className="text-2xl font-bold text-[#11181C]">Track Your Grocery Orders</h2>
          <p className="text-sm text-[#4B5563] max-w-md mx-auto leading-relaxed">
            Login with your mobile number (no OTP required) to see live shop approval, collection readiness, and door delivery updates.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-6 py-2.5 text-sm font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] transition-colors cursor-pointer"
            >
              Customer Login
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#11181C]">My Orders</h2>
          <p className="text-sm text-[#4B5563]">
            Live updates from the shopkeeper for{' '}
            {user
              ? user.displayName || user.phoneNumber || user.email
              : `${mobileSession?.name} (${mobileSession?.phone})`}
          </p>
        </div>
        <button
          type="button"
          onClick={onBrowseShop}
          className="px-4 py-2 text-sm font-semibold text-[#0C831F] bg-[#F0F9F1] border border-[#0C831F]/30 rounded-lg hover:bg-[#0C831F] hover:text-white transition-colors cursor-pointer"
        >
          Order More Groceries
        </button>
      </div>

      {displayedOrders.length === 0 ? (
        <div className="bg-white border border-[#E5E7E1] rounded-2xl p-10 text-center space-y-3">
          <p className="text-base font-semibold text-[#11181C]">No orders placed yet</p>
          <p className="text-sm text-[#6B7280]">
            Browse our fresh grocery shelves, add items to your basket, and book your first order.
          </p>
          <button
            type="button"
            onClick={onBrowseShop}
            className="mt-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0C831F] rounded-lg hover:bg-[#096B19] cursor-pointer"
          >
            Start Shopping
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {displayedOrders.map((order) => (
            <OrderCard
              key={'id' in order ? order.id : order.orderId}
              order={order}
              storeConfig={storeConfig}
              canLoadLineItems={Boolean(user)}
            />
          ))}
        </div>
      )}
    </section>
  );
};
