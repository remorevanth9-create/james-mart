import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { STARTER_CATALOG } from '../data/starterCatalog';
import {
  BLUEPRINT_LIMITS,
  CATEGORY_TO_IMAGE_KEY,
  ID_REGEX,
  type CartItem,
  type CustomerProfile,
  type FulfillmentType,
  type Order,
  type OrderItem,
  type OrderStatus,
  type Product,
  type ProductCategory,
  type StorePublicConfig,
  type StoreSheetsConfig,
} from '../types';

export function sanitizeId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_\-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 100);
  if (cleaned && ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `item_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function clampStr(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

// --- Subscriptions ---

export function subscribeActiveProducts(
  onUpdate: (products: Product[]) => void
): Unsubscribe {
  const path = 'products';
  const q = query(collection(db, path), where('isActive', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
      items.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
      onUpdate(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeAllProductsForOwner(
  onUpdate: (products: Product[]) => void
): Unsubscribe {
  const path = 'products';
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
      items.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
      onUpdate(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeCustomerOrders(
  customerUid: string,
  onUpdate: (orders: Order[]) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(
    collection(db, path),
    where('customerUid', '==', customerUid),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }));
      onUpdate(orders);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeAllOrdersForOwner(
  onUpdate: (orders: Order[]) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }));
      onUpdate(orders);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeOrderItems(
  orderId: string,
  onUpdate: (items: OrderItem[]) => void
): Unsubscribe {
  const path = `orders/${orderId}/items`;
  return onSnapshot(
    collection(db, 'orders', orderId, 'items'),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderItem, 'id'>) }));
      onUpdate(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribePublicStoreConfig(
  onUpdate: (config: StorePublicConfig | null) => void
): Unsubscribe {
  const path = 'storeConfig/public';
  return onSnapshot(
    doc(db, 'storeConfig', 'public'),
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as StorePublicConfig) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export function subscribeSheetsStoreConfig(
  onUpdate: (config: StoreSheetsConfig | null) => void
): Unsubscribe {
  const path = 'storeConfig/sheets';
  return onSnapshot(
    doc(db, 'storeConfig', 'sheets'),
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as StoreSheetsConfig) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export function subscribeCustomerProfile(
  uid: string,
  onUpdate: (profile: CustomerProfile | null) => void
): Unsubscribe {
  const path = `customers/${uid}`;
  return onSnapshot(
    doc(db, 'customers', uid),
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as CustomerProfile) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export async function getCustomerProfileOnce(uid: string): Promise<CustomerProfile | null> {
  const path = `customers/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'customers', uid));
    return snap.exists() ? (snap.data() as CustomerProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveCustomerProfile(profile: {
  uid: string;
  name: string;
  phone: string;
  address: string;
  shopOrLandmark?: string;
}): Promise<void> {
  const path = `customers/${profile.uid}`;
  const cleanName = clampStr(profile.name, BLUEPRINT_LIMITS.NAME_MAX);
  const cleanPhone = clampStr(profile.phone, BLUEPRINT_LIMITS.PHONE_MAX);
  const cleanAddress = clampStr(profile.address, BLUEPRINT_LIMITS.ADDRESS_MAX);
  const cleanLandmark = clampStr(profile.shopOrLandmark, BLUEPRINT_LIMITS.SHOP_LANDMARK_MAX);

  if (cleanName.length < 1 || cleanPhone.length < BLUEPRINT_LIMITS.PHONE_MIN || cleanAddress.length < BLUEPRINT_LIMITS.ADDRESS_MIN) {
    throw new Error('Please enter valid name, phone number, and address.');
  }

  const payload: Record<string, unknown> = {
    uid: profile.uid,
    name: cleanName,
    phone: cleanPhone,
    address: cleanAddress,
    updatedAt: serverTimestamp(),
  };
  if (cleanLandmark.length > 0) {
    payload.shopOrLandmark = cleanLandmark;
  }

  try {
    await setDoc(doc(db, 'customers', profile.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Customer Order Actions ---

export interface PlaceOrderInput {
  user: User;
  cart: CartItem[];
  customerName: string;
  customerPhone: string;
  fulfillmentType: FulfillmentType;
  deliveryAddress: string;
  notes: string;
}

export async function placeCustomerOrder(input: PlaceOrderInput): Promise<{ orderId: string; orderNumber: string }> {
  const { user, cart, customerName, customerPhone, fulfillmentType, deliveryAddress, notes } = input;
  if (cart.length === 0) {
    throw new Error('Your cart is empty.');
  }

  const cleanName = clampStr(customerName, BLUEPRINT_LIMITS.NAME_MAX);
  const cleanPhone = clampStr(customerPhone, BLUEPRINT_LIMITS.PHONE_MAX);
  const cleanAddress = clampStr(deliveryAddress, BLUEPRINT_LIMITS.ADDRESS_MAX);
  const cleanNotes = clampStr(notes, BLUEPRINT_LIMITS.NOTES_MAX);

  if (cleanName.length < 1) throw new Error('Please enter your name.');
  if (cleanPhone.length < BLUEPRINT_LIMITS.PHONE_MIN) {
    throw new Error('Please enter a valid phone number (at least 6 characters).');
  }
  if (fulfillmentType === 'delivery' && cleanAddress.length < BLUEPRINT_LIMITS.ADDRESS_MIN) {
    throw new Error('Please enter a complete delivery address.');
  }

  const orderId = `ord_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const orderNumber = `FB-${String(Math.floor(1000 + (Date.now() % 9000)))}`;

  try {
    await runTransaction(db, async (tx) => {
      // 1. Read all product docs first inside the transaction
      const productSnaps = await Promise.all(
        cart.map((c) => tx.get(doc(db, 'products', c.product.id)))
      );

      let totalAmount = 0;
      let itemCount = 0;
      const summaryParts: string[] = [];

      const lineItemsToWrite: Array<{
        itemId: string;
        productId: string;
        productName: string;
        unit: string;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
        newStock: number;
      }> = [];

      for (let i = 0; i < cart.length; i++) {
        const cartItem = cart[i];
        const snap = productSnaps[i];
        if (!snap.exists()) {
          throw new Error(`"${cartItem.product.name}" is no longer available in the shop.`);
        }
        const liveData = snap.data() as Omit<Product, 'id'>;
        if (!liveData.isActive) {
          throw new Error(`"${liveData.name}" is currently unavailable.`);
        }
        const qty = Math.max(1, Math.floor(cartItem.quantity));
        if (liveData.stock < qty) {
          throw new Error(
            liveData.stock === 0
              ? `"${liveData.name}" just went out of stock.`
              : `Only ${liveData.stock} left of "${liveData.name}". Please reduce quantity.`
          );
        }

        const lineTotal = Math.round(liveData.price * qty * 100) / 100;
        totalAmount += lineTotal;
        itemCount += qty;
        summaryParts.push(`${qty}x ${liveData.name}`);

        lineItemsToWrite.push({
          itemId: `li_${i}_${sanitizeId(cartItem.product.id).slice(0, 40)}`,
          productId: cartItem.product.id,
          productName: clampStr(liveData.name, BLUEPRINT_LIMITS.NAME_MAX),
          unit: clampStr(liveData.unit, BLUEPRINT_LIMITS.UNIT_MAX),
          quantity: qty,
          unitPrice: liveData.price,
          lineTotal,
          newStock: liveData.stock - qty,
        });
      }

      const itemsSummary = clampStr(summaryParts.join(', '), BLUEPRINT_LIMITS.ITEMS_SUMMARY_MAX);
      totalAmount = Math.round(totalAmount * 100) / 100;

      const orderPayload: Record<string, unknown> = {
        orderNumber,
        customerUid: user.uid,
        customerName: cleanName,
        customerPhone: cleanPhone,
        fulfillmentType,
        itemsSummary,
        itemCount,
        totalAmount,
        status: 'pending_approval' as OrderStatus,
        sheetsSynced: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (user.email) {
        orderPayload.customerEmail = clampStr(user.email, BLUEPRINT_LIMITS.EMAIL_MAX);
      }
      if (fulfillmentType === 'delivery' || cleanAddress.length > 0) {
        orderPayload.deliveryAddress = cleanAddress;
      }
      if (cleanNotes.length > 0) {
        orderPayload.notes = cleanNotes;
      }

      // 2. Write parent order
      tx.set(doc(db, 'orders', orderId), orderPayload);

      // 3. Write order line items & atomically decrement backend stock
      for (const li of lineItemsToWrite) {
        tx.set(doc(db, 'orders', orderId, 'items', li.itemId), {
          orderId,
          productId: li.productId,
          productName: li.productName,
          unit: li.unit,
          quantity: li.quantity,
          unitPrice: li.unitPrice,
          lineTotal: li.lineTotal,
        });

        tx.update(doc(db, 'products', li.productId), {
          stock: li.newStock,
          lastOrderId: orderId,
          updatedAt: serverTimestamp(),
        });
      }
    });

    return { orderId, orderNumber };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission') && !err.message.includes('PERMISSION_DENIED')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `orders/${orderId}`);
  }
}

export async function cancelOrderByCustomer(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Shop Owner Actions ---

export async function seedStarterCatalog(): Promise<number> {
  const path = 'products';
  try {
    const batch = writeBatch(db);
    for (const item of STARTER_CATALOG) {
      batch.set(doc(db, 'products', item.id), {
        name: item.name,
        category: item.category,
        unit: item.unit,
        price: item.price,
        mrp: item.mrp,
        stock: item.stock,
        imageKey: item.imageKey,
        description: item.description,
        isActive: item.isActive,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(
      doc(db, 'storeConfig', 'public'),
      {
        storeName: 'FreshBasket',
        tagline: 'Neighborhood grocery store · Fast pickup & doorstep delivery',
        pickupAddress: 'Shop 14, Main Market Lane, Ground Floor',
        storeHours: '7:00 AM – 10:30 PM Daily',
        deliveryNote: 'Free local delivery on orders above ₹299',
        isShopOpen: true,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();
    return STARTER_CATALOG.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function upsertProductByOwner(
  product: Omit<Product, 'updatedAt'>
): Promise<void> {
  const id = sanitizeId(product.id || product.name);
  const path = `products/${id}`;
  const category = product.category;
  const imageKey = product.imageKey || CATEGORY_TO_IMAGE_KEY[category];

  const payload: Record<string, unknown> = {
    name: clampStr(product.name, BLUEPRINT_LIMITS.NAME_MAX),
    category,
    unit: clampStr(product.unit, BLUEPRINT_LIMITS.UNIT_MAX),
    price: Math.max(0, Math.round(Number(product.price) * 100) / 100),
    stock: Math.max(0, Math.floor(Number(product.stock))),
    imageKey,
    isActive: Boolean(product.isActive),
    updatedAt: serverTimestamp(),
  };

  if (typeof product.mrp === 'number' && !Number.isNaN(product.mrp) && product.mrp >= 0) {
    payload.mrp = Math.round(product.mrp * 100) / 100;
  }
  const cleanUrl = clampStr(product.imageUrl, BLUEPRINT_LIMITS.IMAGE_URL_MAX);
  if (cleanUrl.length > 0) {
    payload.imageUrl = cleanUrl;
  }
  const cleanDesc = clampStr(product.description, BLUEPRINT_LIMITS.DESCRIPTION_MAX);
  if (cleanDesc.length > 0) {
    payload.description = cleanDesc;
  }

  try {
    await setDoc(doc(db, 'products', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adjustProductStockByOwner(
  productId: string,
  delta: number
): Promise<void> {
  const path = `products/${productId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'products', productId);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const current = (snap.data() as Product).stock;
      const nextStock = Math.max(0, Math.floor(current + delta));
      tx.update(ref, {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setProductStockExactByOwner(
  productId: string,
  newStock: number
): Promise<void> {
  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      stock: Math.max(0, Math.floor(newStock)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setProductPriceExactByOwner(
  productId: string,
  newPrice: number
): Promise<void> {
  const path = `products/${productId}`;
  const cleanPrice = Math.max(0, Math.min(100000, Math.round(newPrice * 100) / 100));
  try {
    await updateDoc(doc(db, 'products', productId), {
      price: cleanPrice,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleProductActiveByOwner(
  productId: string,
  isActive: boolean
): Promise<void> {
  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProductByOwner(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateOrderByOwner(
  orderId: string,
  updates: {
    status: OrderStatus;
    shopMessage?: string;
    fulfillmentType?: FulfillmentType;
    sheetsSynced?: boolean;
  }
): Promise<void> {
  const path = `orders/${orderId}`;
  const payload: Record<string, unknown> = {
    status: updates.status,
    updatedAt: serverTimestamp(),
  };
  if (updates.shopMessage !== undefined) {
    payload.shopMessage = clampStr(updates.shopMessage, BLUEPRINT_LIMITS.SHOP_MESSAGE_MAX);
  }
  if (updates.fulfillmentType !== undefined) {
    payload.fulfillmentType = updates.fulfillmentType;
  }
  if (updates.sheetsSynced !== undefined) {
    payload.sheetsSynced = updates.sheetsSynced;
  }

  try {
    await updateDoc(doc(db, 'orders', orderId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function cancelAndRestockOrderByOwner(
  orderId: string,
  shopMessage = 'Order cancelled by shop and items returned to stock.'
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    const itemsSnap = await getDocs(collection(db, 'orders', orderId, 'items'));
    const items = itemsSnap.docs.map((d) => d.data() as OrderItem);

    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'orders', orderId);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) return;

      const productSnaps = await Promise.all(
        items.map((item) => tx.get(doc(db, 'products', item.productId)))
      );

      for (let i = 0; i < items.length; i++) {
        const pSnap = productSnaps[i];
        if (pSnap.exists()) {
          const currentStock = (pSnap.data() as Product).stock;
          tx.update(doc(db, 'products', items[i].productId), {
            stock: currentStock + items[i].quantity,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(orderRef, {
        status: 'cancelled',
        shopMessage: clampStr(shopMessage, BLUEPRINT_LIMITS.SHOP_MESSAGE_MAX),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function bulkImportProductsFromSheet(
  rows: Array<{
    id: string;
    name: string;
    category: ProductCategory;
    unit: string;
    price: number;
    mrp?: number;
    stock: number;
    isActive: boolean;
    imageUrl?: string;
    description?: string;
  }>
): Promise<number> {
  const path = 'products';
  try {
    // Firestore writeBatch supports up to 500 writes per batch
    const chunkSize = 400;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const id = sanitizeId(row.id || row.name);
        const payload: Record<string, unknown> = {
          name: clampStr(row.name, BLUEPRINT_LIMITS.NAME_MAX),
          category: row.category,
          unit: clampStr(row.unit || '1 pc', BLUEPRINT_LIMITS.UNIT_MAX),
          price: Math.max(0, Math.round(row.price * 100) / 100),
          stock: Math.max(0, Math.floor(row.stock)),
          imageKey: CATEGORY_TO_IMAGE_KEY[row.category],
          isActive: row.isActive,
          updatedAt: serverTimestamp(),
        };
        if (typeof row.mrp === 'number' && !Number.isNaN(row.mrp) && row.mrp >= 0) {
          payload.mrp = Math.round(row.mrp * 100) / 100;
        }
        const cleanUrl = clampStr(row.imageUrl, BLUEPRINT_LIMITS.IMAGE_URL_MAX);
        if (cleanUrl.length > 0) {
          payload.imageUrl = cleanUrl;
        }
        const cleanDesc = clampStr(row.description, BLUEPRINT_LIMITS.DESCRIPTION_MAX);
        if (cleanDesc.length > 0) {
          payload.description = cleanDesc;
        }
        batch.set(doc(db, 'products', id), payload);
      }
      await batch.commit();
    }
    return rows.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function savePublicStoreConfig(config: Omit<StorePublicConfig, 'updatedAt'>): Promise<void> {
  const path = 'storeConfig/public';
  try {
    await setDoc(doc(db, 'storeConfig', 'public'), {
      storeName: clampStr(config.storeName, 80) || 'FreshBasket',
      tagline: clampStr(config.tagline, 160),
      pickupAddress: clampStr(config.pickupAddress, 240),
      storeHours: clampStr(config.storeHours, 80),
      deliveryNote: clampStr(config.deliveryNote, 160),
      isShopOpen: Boolean(config.isShopOpen),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveSheetsStoreConfig(
  config: Omit<StoreSheetsConfig, 'updatedAt'>
): Promise<void> {
  const path = 'storeConfig/sheets';
  try {
    await setDoc(doc(db, 'storeConfig', 'sheets'), {
      spreadsheetId: clampStr(config.spreadsheetId, 128),
      spreadsheetTitle: clampStr(config.spreadsheetTitle, 120),
      sheetName: clampStr(config.sheetName, 80),
      lastSyncedAt: clampStr(config.lastSyncedAt, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function markOrdersSheetsSynced(orderIds: string[]): Promise<void> {
  if (orderIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of orderIds.slice(0, 400)) {
      batch.update(doc(db, 'orders', id), {
        sheetsSynced: true,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'orders');
  }
}
