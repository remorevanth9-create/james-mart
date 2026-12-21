import { useCallback, useEffect, useRef, useState } from 'react';
import { getProductImageOnce } from '../services/storeService';
import type { Product } from '../types';

/**
 * Fetches compressed custom product photos on demand and caches them by
 * productId + customImageVersion so unchanged images are never re-read.
 */
export function useProductImages(products: Product[]) {
  const [images, setImages] = useState<Record<string, string>>({});
  const fetchedVersionsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    const toFetch: Array<{ id: string; version: string }> = [];

    const activeIdsWithPhoto = new Set<string>();
    for (const p of products) {
      if (p.customImageVersion) {
        activeIdsWithPhoto.add(p.id);
        if (fetchedVersionsRef.current[p.id] !== p.customImageVersion) {
          toFetch.push({ id: p.id, version: p.customImageVersion });
        }
      }
    }

    // Clear stale entries if a photo was reset to default
    const staleIds = Object.keys(fetchedVersionsRef.current).filter(
      (id) => !activeIdsWithPhoto.has(id)
    );
    if (staleIds.length > 0) {
      for (const id of staleIds) {
        delete fetchedVersionsRef.current[id];
      }
      setImages((prev) => {
        const next = { ...prev };
        for (const id of staleIds) {
          delete next[id];
        }
        return next;
      });
    }

    if (toFetch.length === 0) return;

    // Mark optimistically to prevent duplicate parallel fetches
    for (const entry of toFetch) {
      fetchedVersionsRef.current[entry.id] = entry.version;
    }

    void Promise.all(
      toFetch.map(async ({ id, version }) => {
        try {
          const dataUrl = await getProductImageOnce(id);
          if (!cancelled && dataUrl && fetchedVersionsRef.current[id] === version) {
            setImages((prev) => (prev[id] === dataUrl ? prev : { ...prev, [id]: dataUrl }));
          }
        } catch {
          // Allow retry on next version update or mount if fetch transiently fails
          if (fetchedVersionsRef.current[id] === version) {
            delete fetchedVersionsRef.current[id];
          }
        }
      })
    );

    return () => {
      cancelled = true;
    };
  }, [products]);

  const setCachedImage = useCallback((productId: string, version: string, dataUrl: string) => {
    fetchedVersionsRef.current[productId] = version;
    setImages((prev) => ({ ...prev, [productId]: dataUrl }));
  }, []);

  const clearCachedImage = useCallback((productId: string) => {
    delete fetchedVersionsRef.current[productId];
    setImages((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }, []);

  return { images, setCachedImage, clearCachedImage };
}
