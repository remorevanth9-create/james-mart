export const OWNER_EMAIL = 'remorevanth9@gmail.com';

export const PRODUCT_CATEGORIES = [
  'Fruits & Vegetables',
  'Dairy, Bread & Eggs',
  'Staples & Grains',
  'Snacks & Drinks',
  'Household & Care',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const IMAGE_KEYS = [
  'fruits_veg',
  'dairy_bakery',
  'staples_grains',
  'snacks_beverages',
  'household_care',
] as const;

export type ImageKey = (typeof IMAGE_KEYS)[number];

export const CATEGORY_TO_IMAGE_KEY: Record<ProductCategory, ImageKey> = {
  'Fruits & Vegetables': 'fruits_veg',
  'Dairy, Bread & Eggs': 'dairy_bakery',
  'Staples & Grains': 'staples_grains',
  'Snacks & Drinks': 'snacks_beverages',
  'Household & Care': 'household_care',
};

export const CATEGORY_IMAGES: Record<ImageKey, string> = {
  fruits_veg: '/src/assets/images/cat_fruits_veg_1796220116597.jpg',
  dairy_bakery: '/src/assets/images/cat_dairy_bakery_1796220116861.jpg',
  staples_grains: '/src/assets/images/cat_staples_grains_1796220116991.jpg',
  snacks_beverages: '/src/assets/images/cat_snacks_beverages_1796220117115.jpg',
  household_care: '/src/assets/images/cat_household_care_1796220118267.jpg',
};

export const HERO_IMAGE = '/src/assets/images/hero_grocery_delivery_1796220116608.jpg';

export type OrderStatus =
  | 'pending_approval'
  | 'approved'
  | 'ready_pickup'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled';

export type FulfillmentType = 'pickup' | 'delivery';

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  unit: string;
  price: number;
  mrp?: number;
  stock: number;
  imageKey: ImageKey;
  imageUrl?: string;
  description?: string;
  isActive: boolean;
  lastOrderId?: string;
  updatedAt?: unknown;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  fulfillmentType: FulfillmentType;
  deliveryAddress?: string;
  notes?: string;
  itemsSummary: string;
  itemCount: number;
  totalAmount: number;
  status: OrderStatus;
  shopMessage?: string;
  sheetsSynced: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface CustomerProfile {
  uid: string;
  name: string;
  phone: string;
  address: string;
  shopOrLandmark?: string;
  updatedAt?: unknown;
}

export interface StorePublicConfig {
  storeName: string;
  tagline?: string;
  pickupAddress?: string;
  storeHours?: string;
  deliveryNote?: string;
  isShopOpen: boolean;
  updatedAt?: unknown;
}

export interface StoreSheetsConfig {
  spreadsheetId: string;
  spreadsheetTitle?: string;
  sheetName: string;
  lastSyncedAt?: string;
  updatedAt?: unknown;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export const BLUEPRINT_LIMITS = {
  NAME_MAX: 100,
  UNIT_MAX: 40,
  DESCRIPTION_MAX: 300,
  IMAGE_URL_MAX: 500,
  PHONE_MIN: 6,
  PHONE_MAX: 24,
  ADDRESS_MIN: 3,
  ADDRESS_MAX: 300,
  SHOP_LANDMARK_MAX: 120,
  NOTES_MAX: 300,
  SHOP_MESSAGE_MAX: 300,
  ITEMS_SUMMARY_MAX: 500,
  EMAIL_MAX: 120,
} as const;
