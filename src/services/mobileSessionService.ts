import type { MobileCustomerSession } from '../types';

const STORAGE_KEY = 'fb_mobile_customer_v1';
const MOBILE_UID_REGEX = /^mob_[a-zA-Z0-9]{16,40}$/;
const MAX_SAVED_ORDERS = 50;

function randomAlnum(length: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function generateMobileCustomerUid(): string {
  return `mob_${randomAlnum(24)}`;
}

export function generateOrderId(): string {
  return `ord_${Date.now().toString(36)}_${randomAlnum(20)}`;
}

export function isMobileCustomerUid(uid: string | null | undefined): boolean {
  return typeof uid === 'string' && MOBILE_UID_REGEX.test(uid);
}

export function loadMobileSession(): MobileCustomerSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MobileCustomerSession>;
    if (
      !parsed ||
      !isMobileCustomerUid(parsed.uid) ||
      typeof parsed.name !== 'string' ||
      typeof parsed.phone !== 'string' ||
      typeof parsed.address !== 'string'
    ) {
      return null;
    }
    const orderIds = Array.isArray(parsed.orderIds)
      ? parsed.orderIds
          .filter((id): id is string => typeof id === 'string' && /^[a-zA-Z0-9_\-]{1,128}$/.test(id))
          .slice(0, MAX_SAVED_ORDERS)
      : [];
    return {
      uid: parsed.uid!,
      name: parsed.name,
      phone: parsed.phone,
      address: parsed.address,
      shopOrLandmark: typeof parsed.shopOrLandmark === 'string' ? parsed.shopOrLandmark : '',
      orderIds,
    };
  } catch {
    return null;
  }
}

export function saveMobileSession(input: {
  name: string;
  phone: string;
  address: string;
  shopOrLandmark?: string;
}): MobileCustomerSession {
  const existing = loadMobileSession();
  const session: MobileCustomerSession = {
    uid: existing?.uid && isMobileCustomerUid(existing.uid) ? existing.uid : generateMobileCustomerUid(),
    name: input.name.trim(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    shopOrLandmark: (input.shopOrLandmark ?? '').trim(),
    orderIds: existing?.orderIds ?? [],
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
  return session;
}

export function addOrderIdToMobileSession(orderId: string): MobileCustomerSession | null {
  const existing = loadMobileSession();
  if (!existing) return null;
  const nextIds = [orderId, ...existing.orderIds.filter((id) => id !== orderId)].slice(
    0,
    MAX_SAVED_ORDERS
  );
  const updated: MobileCustomerSession = { ...existing, orderIds: nextIds };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function clearMobileSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
