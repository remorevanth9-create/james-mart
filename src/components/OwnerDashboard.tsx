import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Store,
  Truck,
  PackageCheck,
  XCircle,
  Plus,
  Minus,
  Trash2,
  FileSpreadsheet,
  Download,
  Upload,
  RefreshCw,
  Edit3,
  ExternalLink,
  AlertCircle,
  Check,
  Compass,
  Clock,
  ArrowRight,
  Camera,
  ShieldCheck,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  CATEGORY_IMAGES,
  CATEGORY_TO_IMAGE_KEY,
  isAdminAccount,
  OWNER_EMAIL,
  PRODUCT_CATEGORIES,
  type Order,
  type OrderStatus,
  type Product,
  type ProductCategory,
  type StorePublicConfig,
  type StoreSheetsConfig,
} from '../types';
import {
  adjustProductStockByOwner,
  bulkImportProductsFromSheet,
  cancelAndRestockOrderByOwner,
  deleteProductByOwner,
  deleteProductPhotoByOwner,
  markOrdersSheetsSynced,
  sanitizeId,
  saveProductPhotoByOwner,
  savePublicStoreConfig,
  saveSheetsStoreConfig,
  seedStarterCatalog,
  setProductPriceExactByOwner,
  setProductStockExactByOwner,
  subscribeAllOrdersForOwner,
  subscribeAllProductsForOwner,
  subscribeSheetsStoreConfig,
  toggleProductActiveByOwner,
  updateOrderByOwner,
  upsertProductByOwner,
} from '../services/storeService';
import {
  createInventorySpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  parseInventoryCsvText,
  readInventoryFromSheet,
  writeInventoryToSheet,
  type ParsedSheetProduct,
} from '../services/sheetsService';
import {
  connectGoogleSheetsAuth,
  disconnectGoogleSheetsAuth,
  getSheetsAccessToken,
  initSheetsAuth,
} from '../firebase';
import { generateSampleKiranamCsv } from '../data/starterCatalog';
import { useProductImages } from '../hooks/useProductImages';
import { formatPhotoSizeKb, type CompressedPhoto } from '../utils/imageCapture';
import { CameraPhotoModal } from './CameraPhotoModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { ConfirmDialog } from './ConfirmDialog';

interface OwnerDashboardProps {
  user: User | null;
  storeConfig: StorePublicConfig | null;
  onSignIn: () => Promise<void>;
  authError?: string | null;
  onBackToStore: () => void;
}

type OwnerTab = 'orders' | 'inventory' | 'sheets';

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_approval: 'Pending Approval',
  approved: 'Approved · Packing',
  ready_pickup: 'Ready · Please Collect',
  out_for_delivery: 'Shop Will Deliver',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

interface InlineNumberCellProps {
  value: number;
  ariaLabel: string;
  prefix?: string;
  allowDecimal?: boolean;
  inputClassName?: string;
  onCommit: (nextValue: number) => Promise<void>;
}

const InlineNumberCell: React.FC<InlineNumberCellProps> = ({
  value,
  ariaLabel,
  prefix,
  allowDecimal = false,
  inputClassName = '',
  onCommit,
}) => {
  const [draft, setDraft] = useState(String(value));
  const [isFocused, setIsFocused] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [value, isFocused]);

  const parsedDraft = allowDecimal ? parseFloat(draft) : parseInt(draft, 10);
  const isDirty =
    draft.trim() !== '' &&
    !Number.isNaN(parsedDraft) &&
    parsedDraft >= 0 &&
    parsedDraft !== value;

  const commitIfValid = async () => {
    if (draft.trim() === '' || Number.isNaN(parsedDraft) || parsedDraft < 0) {
      setDraft(String(value));
      return;
    }
    if (parsedDraft === value) return;
    setIsSaving(true);
    try {
      await onCommit(parsedDraft);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1600);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-1">
      {prefix ? <span className="text-xs font-semibold text-[#6B7280]">{prefix}</span> : null}
      <input
        type="number"
        min={0}
        step={allowDecimal ? '0.01' : '1'}
        aria-label={ariaLabel}
        value={draft}
        disabled={isSaving}
        onFocus={() => setIsFocused(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setIsFocused(false);
          void commitIfValid();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(String(value));
            e.currentTarget.blur();
          }
        }}
        className={inputClassName}
      />
      {isDirty ? (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void commitIfValid()}
          title="Save change live"
          aria-label={`Save ${ariaLabel}`}
          className="px-2 py-1 text-[11px] font-bold text-white bg-[#0C831F] rounded hover:bg-[#096B19] cursor-pointer"
        >
          Save
        </button>
      ) : savedFlash ? (
        <Check className="w-3.5 h-3.5 text-[#0C831F]" aria-label="Saved live" />
      ) : null}
    </div>
  );
};

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({
  user,
  storeConfig,
  onSignIn,
  authError,
  onBackToStore,
}) => {
  const [activeTab, setActiveTab] = useState<OwnerTab>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [sheetsConfig, setSheetsConfig] = useState<StoreSheetsConfig | null>(null);
  const [orderFilter, setOrderFilter] = useState<'pending' | 'active' | 'all'>('active');
  const [showOwnerGuide, setShowOwnerGuide] = useState(true);
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // Inventory editing & adding
  const [invSearch, setInvSearch] = useState('');
  const [invCategory, setInvCategory] = useState<string>('All');
  const [invLowStockOnly, setInvLowStockOnly] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [formName, setFormName] = useState('');
  const [formCat, setFormCat] = useState<ProductCategory>('Fruits & Vegetables');
  const [formUnit, setFormUnit] = useState('500 g');
  const [formPrice, setFormPrice] = useState('50');
  const [formMrp, setFormMrp] = useState('');
  const [formStock, setFormStock] = useState('20');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formPendingPhoto, setFormPendingPhoto] = useState<CompressedPhoto | null>(null);
  const [formDesc, setFormDesc] = useState('');
  const [isSavingProduct, setIsSavingProduct] = useState(false);

  // Camera photo capture modal target (either existing product row or 'form')
  const [photoTarget, setPhotoTarget] = useState<
    | { mode: 'product'; product: Product }
    | { mode: 'form' }
    | null
  >(null);

  // Store settings quick edit
  const [shopNameDraft, setShopNameDraft] = useState(storeConfig?.storeName || 'FreshBasket');
  const [pickupAddressDraft, setPickupAddressDraft] = useState(
    storeConfig?.pickupAddress || 'Shop 14, Main Market Lane, Ground Floor'
  );
  const [storeHoursDraft, setStoreHoursDraft] = useState(
    storeConfig?.storeHours || '7:00 AM – 10:30 PM Daily'
  );
  const [deliveryTaxDraft, setDeliveryTaxDraft] = useState(
    String(storeConfig?.deliveryTaxPercent ?? 0)
  );
  const [isShopOpenDraft, setIsShopOpenDraft] = useState(storeConfig?.isShopOpen ?? true);
  const [savingShopInfo, setSavingShopInfo] = useState(false);

  // Google Sheets state
  const [sheetsToken, setSheetsToken] = useState<string | null>(() => getSheetsAccessToken());
  const [sheetsUserEmail, setSheetsUserEmail] = useState<string | null>(null);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [detectedTabs, setDetectedTabs] = useState<string[]>([]);
  const [selectedTab, setSelectedTab] = useState('');
  const [detectedTitle, setDetectedTitle] = useState('');
  const [sheetsBusy, setSheetsBusy] = useState(false);
  const [autoSyncSheet, setAutoSyncSheet] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const productFormRef = React.useRef<HTMLFormElement | null>(null);

  // Confirmation Dialog state
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    details?: string[];
    confirmLabel: string;
    tone: 'primary' | 'danger';
    action: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const isOwner = isAdminAccount(user);
  const {
    images: customProductImages,
    setCachedImage,
    clearCachedImage,
  } = useProductImages(products);

  useEffect(() => {
    if (!isOwner) return;
    const u1 = subscribeAllOrdersForOwner(setOrders);
    const u2 = subscribeAllProductsForOwner(setProducts);
    const u3 = subscribeSheetsStoreConfig((cfg) => {
      setSheetsConfig(cfg);
      if (cfg) {
        setSheetUrlInput(cfg.spreadsheetId);
        setSelectedTab(cfg.sheetName);
        setDetectedTitle(cfg.spreadsheetTitle || '');
      }
    });
    return () => {
      u1();
      u2();
      u3();
    };
  }, [isOwner]);

  useEffect(() => {
    if (storeConfig) {
      setShopNameDraft(storeConfig.storeName);
      setPickupAddressDraft(storeConfig.pickupAddress || '');
      setStoreHoursDraft(storeConfig.storeHours || '');
      setDeliveryTaxDraft(String(storeConfig.deliveryTaxPercent ?? 0));
      setIsShopOpenDraft(storeConfig.isShopOpen);
    }
  }, [storeConfig]);

  useEffect(() => {
    const unsub = initSheetsAuth(
      (u, token) => {
        setSheetsToken(token);
        setSheetsUserEmail(u.email);
      },
      () => {
        setSheetsToken(null);
        setSheetsUserEmail(null);
      }
    );
    return () => unsub();
  }, []);

  // Optional 20s auto-sync from Google Sheets when enabled by owner
  useEffect(() => {
    if (!isOwner || !autoSyncSheet || !sheetsToken || !sheetsConfig?.spreadsheetId) {
      return;
    }
    const tab = selectedTab || sheetsConfig.sheetName;
    if (!tab) return;

    const runAutoPull = async () => {
      try {
        const rows = await readInventoryFromSheet(sheetsConfig.spreadsheetId, tab, sheetsToken);
        if (rows.length > 0) {
          await bulkImportProductsFromSheet(rows);
          await saveSheetsStoreConfig({
            spreadsheetId: sheetsConfig.spreadsheetId,
            spreadsheetTitle: sheetsConfig.spreadsheetTitle || detectedTitle,
            sheetName: tab,
            lastSyncedAt: new Date().toLocaleString(),
          });
        }
      } catch (err) {
        setAutoSyncSheet(false);
        setStatusNotice({
          tone: 'err',
          text:
            err instanceof Error
              ? `Auto-sync paused: ${err.message}`
              : 'Google Sheets auto-sync paused due to an error.',
        });
      }
    };

    const timer = window.setInterval(() => {
      void runAutoPull();
    }, 20000);

    return () => window.clearInterval(timer);
  }, [
    isOwner,
    autoSyncSheet,
    sheetsToken,
    sheetsConfig?.spreadsheetId,
    sheetsConfig?.sheetName,
    sheetsConfig?.spreadsheetTitle,
    selectedTab,
    detectedTitle,
  ]);

  if (!user) {
    return (
      <section className="max-w-md mx-auto py-16 px-4 text-center">
        <div className="bg-white border border-[#E4E9DF] rounded-2xl p-8 space-y-5 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#EAF8EC] text-[#0C831F] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-2xl font-extrabold text-[#11181C]">Admin Login</h2>
            <p className="text-sm text-[#4B5563]">
              Restricted area. Sign in with the authorized store administrator Google account to manage orders, stock, and product photos.
            </p>
          </div>
          {authError ? (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#991B1B] flex items-start gap-2 text-left">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          ) : null}
          <div className="pt-1 flex flex-col items-center gap-3">
            <GoogleSignInButton onClick={() => void onSignIn()} label="Sign in as Admin" />
            <button
              type="button"
              onClick={onBackToStore}
              className="text-xs font-medium text-[#6B7280] hover:text-[#11181C] cursor-pointer"
            >
              Return to Customer Storefront
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!isOwner) {
    return null;
  }

  const pendingOrdersCount = orders.filter((o) => o.status === 'pending_approval').length;
  const readyOrDeliveryCount = orders.filter(
    (o) => o.status === 'approved' || o.status === 'ready_pickup' || o.status === 'out_for_delivery'
  ).length;
  const unsyncedOrders = orders.filter((o) => !o.sheetsSynced && o.status !== 'cancelled');
  const lowStockCount = products.filter((p) => p.stock <= 5).length;

  const filteredOrders =
    orderFilter === 'pending'
      ? orders.filter((o) => o.status === 'pending_approval')
      : orderFilter === 'active'
        ? orders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled')
        : orders;

  const filteredProducts = products.filter((p) => {
    if (invCategory !== 'All' && p.category !== invCategory) return false;
    if (invLowStockOnly && p.stock > 5) return false;
    const q = invSearch.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
  });

  const handleOrderStatus = async (order: Order, nextStatus: OrderStatus) => {
    setBusyOrderId(order.id);
    setStatusNotice(null);
    try {
      const msg = messageDrafts[order.id] ?? order.shopMessage ?? '';
      await updateOrderByOwner(order.id, {
        status: nextStatus,
        shopMessage: msg,
        fulfillmentType:
          nextStatus === 'ready_pickup'
            ? 'pickup'
            : nextStatus === 'out_for_delivery'
              ? 'delivery'
              : order.fulfillmentType,
      });
      setStatusNotice({
        tone: 'ok',
        text: `Order ${order.orderNumber} updated to "${ORDER_STATUS_LABELS[nextStatus]}". Customer sees this immediately.`,
      });
    } catch (err) {
      setStatusNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to update order status.',
      });
    } finally {
      setBusyOrderId(null);
    }
  };

  const requestCancelAndRestock = (order: Order) => {
    setConfirmState({
      isOpen: true,
      title: `Cancel Order ${order.orderNumber} & Restock?`,
      description:
        'This will mark the order as cancelled and return all ordered quantities back to your live shop stock.',
      details: [order.itemsSummary],
      confirmLabel: 'Cancel & Restock',
      tone: 'danger',
      action: async () => {
        await cancelAndRestockOrderByOwner(order.id);
        setStatusNotice({
          tone: 'ok',
          text: `Order ${order.orderNumber} cancelled and stock restored.`,
        });
      },
    });
  };

  const openNewProductForm = () => {
    setEditingProduct(null);
    setFormName('');
    setFormCat('Fruits & Vegetables');
    setFormUnit('500 g');
    setFormPrice('50');
    setFormMrp('');
    setFormStock('20');
    setFormImageUrl('');
    setFormPendingPhoto(null);
    setFormDesc('');
    setShowProductForm(true);
  };

  const openEditProductForm = (p: Product) => {
    setEditingProduct(p);
    setFormName(p.name);
    setFormCat(p.category);
    setFormUnit(p.unit);
    setFormPrice(String(p.price));
    setFormMrp(p.mrp !== undefined ? String(p.mrp) : '');
    setFormStock(String(p.stock));
    setFormImageUrl(p.imageUrl || '');
    setFormPendingPhoto(null);
    setFormDesc(p.description || '');
    setShowProductForm(true);
    setTimeout(() => {
      productFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProduct(true);
    setStatusNotice(null);
    try {
      const targetId = sanitizeId(editingProduct?.id || formName);
      await upsertProductByOwner({
        id: targetId,
        name: formName,
        category: formCat,
        unit: formUnit,
        price: parseFloat(formPrice) || 0,
        mrp: formMrp ? parseFloat(formMrp) : undefined,
        stock: parseInt(formStock, 10) || 0,
        imageKey: CATEGORY_TO_IMAGE_KEY[formCat],
        imageUrl: formImageUrl.trim() || undefined,
        customImageVersion: editingProduct?.customImageVersion,
        description: formDesc.trim() || undefined,
        isActive: editingProduct ? editingProduct.isActive : true,
      });
      if (formPendingPhoto) {
        const version = await saveProductPhotoByOwner(targetId, formPendingPhoto);
        setCachedImage(targetId, version, formPendingPhoto.dataUrl);
      }
      setFormPendingPhoto(null);
      setShowProductForm(false);
      setStatusNotice({ tone: 'ok', text: `Saved "${formName}" to live shop inventory.` });
    } catch (err) {
      setStatusNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to save product.',
      });
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleSaveCapturedPhoto = async (photo: CompressedPhoto) => {
    if (!photoTarget) return;
    if (photoTarget.mode === 'form') {
      if (editingProduct) {
        const version = await saveProductPhotoByOwner(editingProduct.id, photo);
        setCachedImage(editingProduct.id, version, photo.dataUrl);
        setEditingProduct({ ...editingProduct, customImageVersion: version });
        setFormPendingPhoto(null);
        setStatusNotice({
          tone: 'ok',
          text: `Updated photo for "${editingProduct.name}" live on the storefront.`,
        });
      } else {
        setFormPendingPhoto(photo);
      }
      return;
    }

    const prod = photoTarget.product;
    const version = await saveProductPhotoByOwner(prod.id, photo);
    setCachedImage(prod.id, version, photo.dataUrl);
    setStatusNotice({
      tone: 'ok',
      text: `Updated photo for "${prod.name}" live on the storefront.`,
    });
  };

  const handleResetCapturedPhoto = async () => {
    if (!photoTarget) return;
    if (photoTarget.mode === 'form') {
      if (formPendingPhoto) {
        setFormPendingPhoto(null);
        return;
      }
      if (editingProduct) {
        await deleteProductPhotoByOwner(editingProduct.id);
        clearCachedImage(editingProduct.id);
        setEditingProduct({ ...editingProduct, customImageVersion: undefined });
        setStatusNotice({
          tone: 'ok',
          text: `Reset photo for "${editingProduct.name}" back to default studio image.`,
        });
      }
      return;
    }

    const prod = photoTarget.product;
    await deleteProductPhotoByOwner(prod.id);
    clearCachedImage(prod.id);
    setStatusNotice({
      tone: 'ok',
      text: `Reset photo for "${prod.name}" back to default studio image.`,
    });
  };

  const handleSeedStarter = async () => {
    setStatusNotice(null);
    try {
      const count = await seedStarterCatalog();
      setStatusNotice({
        tone: 'ok',
        text: `Loaded ${count} starter grocery items across all 5 categories.`,
      });
    } catch (err) {
      setStatusNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load starter catalog.',
      });
    }
  };

  const parseTaxDraft = () => {
    const parsed = parseFloat(deliveryTaxDraft);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(50, Math.round(parsed * 100) / 100);
  };

  const handleSaveShopInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingShopInfo(true);
    const nextTax = parseTaxDraft();
    try {
      await savePublicStoreConfig({
        storeName: shopNameDraft,
        tagline: storeConfig?.tagline || 'Neighborhood grocery store · Fast pickup & doorstep delivery',
        pickupAddress: pickupAddressDraft,
        storeHours: storeHoursDraft,
        deliveryNote:
          nextTax > 0
            ? `Door delivery includes a ${nextTax}% delivery tax`
            : 'No extra delivery tax on orders',
        deliveryTaxPercent: nextTax,
        isShopOpen: isShopOpenDraft,
      });
      setDeliveryTaxDraft(String(nextTax));
      setStatusNotice({
        tone: 'ok',
        text: `Store settings updated. Door delivery tax is now ${nextTax}%.`,
      });
    } catch (err) {
      setStatusNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to save store settings.',
      });
    } finally {
      setSavingShopInfo(false);
    }
  };

  // --- Google Sheets Handlers ---
  const handleConnectSheets = async () => {
    setStatusNotice(null);
    setSheetsBusy(true);
    try {
      const { user: sUser, accessToken } = await connectGoogleSheetsAuth();
      setSheetsToken(accessToken);
      setSheetsUserEmail(sUser.email);
      setStatusNotice({ tone: 'ok', text: `Google Sheets connected as ${sUser.email}.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect Google Sheets.';
      if (msg.includes('popup-closed-by-user')) {
        setStatusNotice({
          tone: 'err',
          text: 'Google sign-in popup was closed. If you saw "Google hasn’t verified this app — currently being tested", click "Continue" (or "Advanced" → "Go to app") inside that Google screen to proceed.',
        });
      } else if (msg.includes('access_denied')) {
        setStatusNotice({
          tone: 'err',
          text: `Google blocked access for this email. Sign in with ${OWNER_EMAIL}, or use the CSV Upload option below without Google login.`,
        });
      } else {
        setStatusNotice({ tone: 'err', text: msg });
      }
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleCsvFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusNotice(null);
    try {
      const text = await file.text();
      const rows = parseInventoryCsvText(text);
      if (rows.length === 0) {
        setStatusNotice({
          tone: 'err',
          text: 'No valid product rows found in that CSV file. Ensure Row 1 has headers (Name, Category, Unit, Price, Stock).',
        });
        return;
      }
      setConfirmState({
        isOpen: true,
        title: `Update Live Inventory from "${file.name}"?`,
        description: `Found ${rows.length} items in this CSV file. Confirming will update prices, stock counts, and availability on your live storefront immediately.`,
        details: rows.slice(0, 8).map((r) => `${r.name} (${r.unit}) · ₹${r.price} · Stock: ${r.stock}`),
        confirmLabel: `Import ${rows.length} Items Now`,
        tone: 'primary',
        action: async () => {
          const updatedCount = await bulkImportProductsFromSheet(rows);
          setStatusNotice({
            tone: 'ok',
            text: `Successfully updated ${updatedCount} grocery items from "${file.name}"!`,
          });
        },
      });
    } catch (err) {
      setStatusNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not read CSV file.',
      });
    }
  };

  const handleLookupSheet = async () => {
    if (!sheetsToken) return;
    setSheetsBusy(true);
    setStatusNotice(null);
    try {
      const id = extractSpreadsheetId(sheetUrlInput);
      const meta = await fetchSpreadsheetMetadata(id, sheetsToken);
      setDetectedTabs(meta.sheetNames);
      setDetectedTitle(meta.title);
      const chosenTab = meta.sheetNames.includes(selectedTab) ? selectedTab : meta.sheetNames[0];
      setSelectedTab(chosenTab);
      await saveSheetsStoreConfig({
        spreadsheetId: meta.spreadsheetId,
        spreadsheetTitle: meta.title,
        sheetName: chosenTab,
        lastSyncedAt: sheetsConfig?.lastSyncedAt || '',
      });
      setStatusNotice({
        tone: 'ok',
        text: `Linked spreadsheet "${meta.title}" (${meta.sheetNames.length} tab${meta.sheetNames.length === 1 ? '' : 's'} detected).`,
      });
    } catch (err) {
      setStatusNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to inspect Google Sheet.',
      });
    } finally {
      setSheetsBusy(false);
    }
  };

  const requestCreateNewSheet = () => {
    if (!sheetsToken) return;
    setConfirmState({
      isOpen: true,
      title: 'Create New Inventory Google Sheet?',
      description: `This will create a new spreadsheet titled "FreshBasket Shop Inventory" in your Google Drive and populate it with ${products.length} current grocery items.`,
      confirmLabel: 'Create Sheet & Export',
      tone: 'primary',
      action: async () => {
        const meta = await createInventorySpreadsheet(products, sheetsToken);
        setSheetUrlInput(meta.spreadsheetId);
        setDetectedTabs(meta.sheetNames);
        setSelectedTab(meta.sheetNames[0]);
        setDetectedTitle(meta.title);
        await saveSheetsStoreConfig({
          spreadsheetId: meta.spreadsheetId,
          spreadsheetTitle: meta.title,
          sheetName: meta.sheetNames[0],
          lastSyncedAt: new Date().toLocaleString(),
        });
        setStatusNotice({
          tone: 'ok',
          text: `Created "${meta.title}" and exported ${products.length} items.`,
        });
      },
    });
  };

  const requestPullFromSheet = async () => {
    if (!sheetsToken || !sheetsConfig?.spreadsheetId) return;
    setSheetsBusy(true);
    setStatusNotice(null);
    try {
      const tab = selectedTab || sheetsConfig.sheetName;
      const rows: ParsedSheetProduct[] = await readInventoryFromSheet(
        sheetsConfig.spreadsheetId,
        tab,
        sheetsToken
      );
      if (rows.length === 0) {
        setStatusNotice({
          tone: 'err',
          text: `No product rows found in "${tab}". Make sure Row 1 has headers (Name, Category, Unit, Price, Stock).`,
        });
        setSheetsBusy(false);
        return;
      }

      setConfirmState({
        isOpen: true,
        title: `Update Website Inventory from "${sheetsConfig.spreadsheetTitle || 'Google Sheet'}"?`,
        description: `Found ${rows.length} items in tab "${tab}". Confirming will update prices, stock counts, and item availability on your live website immediately.`,
        details: rows.slice(0, 8).map((r) => `${r.name} (${r.unit}) · ₹${r.price} · Stock: ${r.stock}`),
        confirmLabel: `Update ${rows.length} Items Now`,
        tone: 'primary',
        action: async () => {
          const updatedCount = await bulkImportProductsFromSheet(rows);
          await saveSheetsStoreConfig({
            spreadsheetId: sheetsConfig.spreadsheetId,
            spreadsheetTitle: sheetsConfig.spreadsheetTitle || detectedTitle,
            sheetName: tab,
            lastSyncedAt: new Date().toLocaleString(),
          });
          setStatusNotice({
            tone: 'ok',
            text: `Successfully updated ${updatedCount} grocery items from Google Sheets in 1 click!`,
          });
        },
      });
    } catch (err) {
      setStatusNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to read Google Sheet.',
      });
    } finally {
      setSheetsBusy(false);
    }
  };

  const requestPushToSheet = () => {
    if (!sheetsToken || !sheetsConfig?.spreadsheetId) return;
    const tab = selectedTab || sheetsConfig.sheetName;
    setConfirmState({
      isOpen: true,
      title: `Sync Live Stock Back to Google Sheet?`,
      description: `This will overwrite rows in "${sheetsConfig.spreadsheetTitle || 'your Google Sheet'}" (tab "${tab}") with the current live stock counts (${products.length} items), reflecting all customer orders placed.`,
      details: products.slice(0, 8).map((p) => `${p.name} — Live Stock: ${p.stock}`),
      confirmLabel: 'Update Google Sheet',
      tone: 'primary',
      action: async () => {
        await writeInventoryToSheet(sheetsConfig.spreadsheetId, tab, products, sheetsToken);
        await markOrdersSheetsSynced(unsyncedOrders.map((o) => o.id));
        await saveSheetsStoreConfig({
          spreadsheetId: sheetsConfig.spreadsheetId,
          spreadsheetTitle: sheetsConfig.spreadsheetTitle || detectedTitle,
          sheetName: tab,
          lastSyncedAt: new Date().toLocaleString(),
        });
        setStatusNotice({
          tone: 'ok',
          text: `Synced ${products.length} items with live stock counts back to Google Sheets.`,
        });
      },
    });
  };

  const runConfirmedAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err) {
      setStatusNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <section className="max-w-6xl mx-auto py-8 px-4 sm:px-6 space-y-6">
      {/* Eye-Catching Shop Owner Header Banner */}
      <div className="rounded-2xl bg-[#0B3B1E] border border-[#14532D] p-6 text-white flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#F8CB46]">
            {storeConfig?.storeName || 'FreshBasket'} ·{' '}
            {storeConfig?.isShopOpen === false ? 'Shop Temporarily Closed' : 'Shop Open for Customers'}
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Shop Owner Control Center
          </h2>
          <p className="text-sm text-[#D1FAE5]">
            Approve orders, update live prices and stock, and sync with Google Sheets in one place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowOwnerGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#11181C] bg-[#F8CB46] rounded-xl hover:bg-[#FACC15] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Compass className="w-4 h-4" />
            <span>{showOwnerGuide ? 'Hide Owner Guide' : 'Show Owner Guide'}</span>
          </button>
          <button
            type="button"
            onClick={onBackToStore}
            className="px-4 py-2 text-xs font-bold text-white bg-white/15 border border-white/25 rounded-xl hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap"
          >
            View Customer Storefront
          </button>
        </div>
      </div>

      {/* Collapsible 3-Step Owner Quick-Start Guide */}
      {showOwnerGuide ? (
        <div className="bg-white border border-[#E4E9DF] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#11181C]">Quick Shopkeeper Workflow</h3>
              <p className="text-xs text-[#64748B]">
                Click any step below to jump directly to that workspace tool.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowOwnerGuide(false)}
              className="text-xs font-semibold text-[#64748B] hover:text-[#11181C] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveTab('orders');
                setOrderFilter('pending');
              }}
              className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-left hover:border-[#D97706] transition-colors cursor-pointer space-y-1"
            >
              <p className="text-xs font-bold text-[#B45309] flex items-center justify-between">
                <span>01. Approve Incoming Orders</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </p>
              <p className="text-xs text-[#78350F] leading-relaxed">
                Tap Approve &amp; Pack, then mark Ready — Please Collect or I Will Deliver Order so customers see live updates.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('inventory');
                setInvLowStockOnly(false);
              }}
              className="p-4 rounded-xl bg-[#EAF8EC] border border-[#BBF7D0] text-left hover:border-[#0C831F] transition-colors cursor-pointer space-y-1"
            >
              <p className="text-xs font-bold text-[#0C831F] flex items-center justify-between">
                <span>02. Update Prices &amp; Stock Live</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </p>
              <p className="text-xs text-[#14532D] leading-relaxed">
                Change any Price (₹) or Stock count right on its table row. Customer shelves update in 1 second.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('sheets')}
              className="p-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-left hover:border-[#2563EB] transition-colors cursor-pointer space-y-1"
            >
              <p className="text-xs font-bold text-[#1D4ED8] flex items-center justify-between">
                <span>03. Sync Google Sheets</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </p>
              <p className="text-xs text-[#1E3A8A] leading-relaxed">
                Pull bulk price edits from your Sheet in 1 click, or push decreased customer order stock back to your Sheet.
              </p>
            </button>
          </div>
        </div>
      ) : null}

      {/* Color-Coded Interactive KPI Action Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            setActiveTab('orders');
            setOrderFilter('pending');
          }}
          className="text-left bg-[#FFFBEB] border border-[#FDE68A] hover:border-[#D97706] rounded-2xl p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs font-bold text-[#B45309]">Pending Approval</p>
          <p className="mt-1 text-2xl font-extrabold text-[#92400E] font-mono tabular-nums">
            {pendingOrdersCount}
          </p>
          <p className="mt-1 text-[11px] text-[#78350F]">Tap to review waiting orders</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('orders');
            setOrderFilter('active');
          }}
          className="text-left bg-[#EAF8EC] border border-[#BBF7D0] hover:border-[#0C831F] rounded-2xl p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs font-bold text-[#0C831F]">Active Pickup / Delivery</p>
          <p className="mt-1 text-2xl font-extrabold text-[#14532D] font-mono tabular-nums">
            {readyOrDeliveryCount}
          </p>
          <p className="mt-1 text-[11px] text-[#166534]">Packing, ready or delivering</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('inventory');
            setInvLowStockOnly(false);
          }}
          className="text-left bg-[#EFF6FF] border border-[#BFDBFE] hover:border-[#2563EB] rounded-2xl p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs font-bold text-[#1D4ED8]">Catalog Items</p>
          <p className="mt-1 text-2xl font-extrabold text-[#1E3A8A] font-mono tabular-nums">
            {products.length}
          </p>
          <p className="mt-1 text-[11px] text-[#1E40AF]">Tap to edit live prices</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('inventory');
            setInvLowStockOnly(true);
          }}
          className={`text-left rounded-2xl p-4 border transition-colors cursor-pointer ${
            lowStockCount > 0
              ? 'bg-[#FEF2F2] border-[#FECACA] hover:border-[#DC2626]'
              : 'bg-white border-[#E4E9DF] hover:border-[#0C831F]'
          }`}
        >
          <p className={`text-xs font-bold ${lowStockCount > 0 ? 'text-[#B91C1C]' : 'text-[#64748B]'}`}>
            Low / Out of Stock
          </p>
          <p
            className={`mt-1 text-2xl font-extrabold font-mono tabular-nums ${
              lowStockCount > 0 ? 'text-[#991B1B]' : 'text-[#11181C]'
            }`}
          >
            {lowStockCount}
          </p>
          <p className={`mt-1 text-[11px] ${lowStockCount > 0 ? 'text-[#7F1D1D]' : 'text-[#64748B]'}`}>
            Items with 5 or fewer left
          </p>
        </button>
      </div>

      {/* Quick Door Delivery Tax Control */}
      <form
        onSubmit={handleSaveShopInfo}
        className="bg-white border border-[#E4E9DF] rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="space-y-0.5 min-w-[220px]">
          <p className="text-xs font-bold text-[#11181C] flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-[#0C831F]" />
            <span>Door Delivery Tax Percentage</span>
          </p>
          <p className="text-[11px] text-[#64748B] tabular-nums">
            Applied only when customers choose Door Delivery (Shop Pickup is always ₹0). Example: ₹500 order ={' '}
            <span className="font-semibold text-[#11181C]">
              ₹{(500 + 500 * (parseTaxDraft() / 100)).toFixed(2)}
            </span>{' '}
            (+₹{(500 * (parseTaxDraft() / 100)).toFixed(2)})
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center border border-[#D1D5DB] rounded-xl bg-[#FAFAF8] px-3 py-1.5">
            <input
              type="number"
              min={0}
              max={50}
              step="0.1"
              aria-label="Door delivery tax percentage"
              value={deliveryTaxDraft}
              onChange={(e) => setDeliveryTaxDraft(e.target.value)}
              className="w-16 text-sm font-mono font-bold text-[#11181C] bg-transparent focus:outline-none text-right"
            />
            <span className="ml-1 text-xs font-bold text-[#4B5563]">%</span>
          </div>
          <button
            type="submit"
            disabled={savingShopInfo}
            className="px-4 py-2 text-xs font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {savingShopInfo ? 'Saving...' : 'Update Tax %'}
          </button>
        </div>
      </form>

      {/* Unsynced Sheet Reminder */}
      {unsyncedOrders.length > 0 && sheetsConfig?.spreadsheetId ? (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-[#92400E]">
            <span className="font-semibold tabular-nums">{unsyncedOrders.length}</span> customer{' '}
            {unsyncedOrders.length === 1 ? 'order has' : 'orders have'} decreased your live backend stock since your last Google Sheet push.
          </p>
          <button
            type="button"
            onClick={() => {
              if (sheetsToken) {
                requestPushToSheet();
              } else {
                setActiveTab('sheets');
              }
            }}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0C831F] rounded-lg hover:bg-[#096B19] cursor-pointer whitespace-nowrap"
          >
            {sheetsToken ? 'Sync Stock to Sheet Now' : 'Connect Sheet to Sync'}
          </button>
        </div>
      ) : null}

      {/* Status Notice */}
      {statusNotice ? (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-sm ${
            statusNotice.tone === 'ok'
              ? 'bg-[#F0F9F1] border-[#BBF7D0] text-[#0C831F]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusNotice.tone === 'ok' ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-xs font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#EEF2EA] rounded-2xl w-fit border border-[#DCE3D5]">
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`px-4 py-2 text-sm font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'orders'
              ? 'bg-[#0C831F] text-white shadow-xs'
              : 'text-[#374151] hover:text-[#11181C]'
          }`}
        >
          Orders &amp; Approvals ({orders.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`px-4 py-2 text-sm font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'inventory'
              ? 'bg-[#0C831F] text-white shadow-xs'
              : 'text-[#374151] hover:text-[#11181C]'
          }`}
        >
          Inventory &amp; Stock ({products.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sheets')}
          className={`px-4 py-2 text-sm font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'sheets'
              ? 'bg-[#0C831F] text-white shadow-xs'
              : 'text-[#374151] hover:text-[#11181C]'
          }`}
        >
          Google Sheets Sync
        </button>
      </div>

      {/* TAB 1: ORDERS */}
      {activeTab === 'orders' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOrderFilter('pending')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl border cursor-pointer ${
                  orderFilter === 'pending'
                    ? 'bg-[#D97706] text-white border-[#D97706]'
                    : 'bg-white text-[#B45309] border-[#FDE68A]'
                }`}
              >
                Pending Approval ({pendingOrdersCount})
              </button>
              <button
                type="button"
                onClick={() => setOrderFilter('active')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl border cursor-pointer ${
                  orderFilter === 'active'
                    ? 'bg-[#0C831F] text-white border-[#0C831F]'
                    : 'bg-white text-[#4B5563] border-[#E4E9DF]'
                }`}
              >
                All Active
              </button>
              <button
                type="button"
                onClick={() => setOrderFilter('all')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl border cursor-pointer ${
                  orderFilter === 'all'
                    ? 'bg-[#11181C] text-white border-[#11181C]'
                    : 'bg-white text-[#4B5563] border-[#E4E9DF]'
                }`}
              >
                All Orders ({orders.length})
              </button>
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white border border-[#E4E9DF] rounded-2xl p-10 text-center space-y-2">
              <Clock className="w-8 h-8 text-[#94A3B8] mx-auto" />
              <p className="text-sm font-semibold text-[#11181C]">No orders in this filter right now</p>
              <p className="text-xs text-[#64748B]">
                New customer orders appear here automatically in real time as soon as a customer books.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((order) => {
                const isBusy = busyOrderId === order.id;
                const isTerminal = order.status === 'completed' || order.status === 'cancelled';
                const statusHeaderBg =
                  order.status === 'pending_approval'
                    ? 'bg-[#FFFBEB] border-b border-[#FDE68A] text-[#92400E]'
                    : order.status === 'approved'
                      ? 'bg-[#EFF6FF] border-b border-[#BFDBFE] text-[#1E40AF]'
                      : order.status === 'ready_pickup' || order.status === 'out_for_delivery'
                        ? 'bg-[#EAF8EC] border-b border-[#BBF7D0] text-[#0C831F]'
                        : order.status === 'cancelled'
                          ? 'bg-[#FEF2F2] border-b border-[#FECACA] text-[#B91C1C]'
                          : 'bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]';
                return (
                  <div
                    key={order.id}
                    className="bg-white border border-[#E4E9DF] rounded-2xl overflow-hidden shadow-xs"
                  >
                    <div className={`px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold ${statusHeaderBg}`}>
                      <span>{ORDER_STATUS_LABELS[order.status]}</span>
                      <span className="font-mono tabular-nums">{order.orderNumber}</span>
                    </div>
                    <div className="p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
                          <span className="font-semibold text-[#11181C] text-sm">{order.customerName}</span>
                          <span aria-hidden="true">·</span>
                          <a
                            href={`tel:${order.customerPhone}`}
                            className="font-mono font-semibold text-[#0C831F] hover:underline"
                          >
                            {order.customerPhone}
                          </a>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#374151]">
                            {order.fulfillmentType === 'pickup' ? 'Shop Pickup' : 'Home Delivery'}
                          </span>
                        </div>

                        <p className="mt-2 text-sm font-semibold text-[#11181C]">
                          {order.itemsSummary}
                        </p>

                        {order.deliveryAddress ? (
                          <p className="mt-1 text-xs text-[#4B5563]">
                            Address: <span className="text-[#11181C]">{order.deliveryAddress}</span>
                          </p>
                        ) : null}

                        {order.notes ? (
                          <p className="mt-1 text-xs text-[#4B5563]">
                            Customer note: <span className="italic">{order.notes}</span>
                          </p>
                        ) : null}
                      </div>

                      <div className="text-right">
                        <p className="text-lg font-bold text-[#11181C] font-mono tabular-nums">
                          ₹{Number.isInteger(order.totalAmount) ? order.totalAmount.toFixed(0) : order.totalAmount.toFixed(2)}
                        </p>
                        {order.deliveryTaxAmount && order.deliveryTaxAmount > 0 ? (
                          <p className="text-[11px] text-[#6B7280] tabular-nums">
                            ₹{Number.isInteger(order.subtotalAmount ?? 0) ? (order.subtotalAmount ?? 0).toFixed(0) : (order.subtotalAmount ?? 0).toFixed(2)} +{' '}
                            {order.deliveryTaxPercent ?? 0}% tax (₹
                            {Number.isInteger(order.deliveryTaxAmount) ? order.deliveryTaxAmount.toFixed(0) : order.deliveryTaxAmount.toFixed(2)})
                          </p>
                        ) : null}
                        <p className="text-xs font-semibold text-[#0C831F]">
                          {ORDER_STATUS_LABELS[order.status]}
                        </p>
                      </div>
                    </div>

                    {!isTerminal ? (
                      <div className="pt-3 border-t border-[#F0F1EC] space-y-3">
                        <input
                          type="text"
                          maxLength={300}
                          value={messageDrafts[order.id] ?? order.shopMessage ?? ''}
                          onChange={(e) =>
                            setMessageDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                          }
                          placeholder="Optional message to customer (e.g., Ready at counter 2, or Delivering in 20 mins)"
                          className="w-full px-3 py-2 text-xs bg-[#FAFAF8] border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleOrderStatus(order, 'approved')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE] disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve & Pack</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleOrderStatus(order, 'ready_pickup')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0C831F] text-white hover:bg-[#096B19] disabled:opacity-50 cursor-pointer"
                          >
                            <Store className="w-3.5 h-3.5" />
                            <span>Ready — Please Collect</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleOrderStatus(order, 'out_for_delivery')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#11181C] text-white hover:bg-[#1F2937] disabled:opacity-50 cursor-pointer"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>I Will Deliver Order</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleOrderStatus(order, 'completed')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D1D5DB] bg-white text-[#11181C] hover:bg-[#F9FAFB] disabled:opacity-50 cursor-pointer"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            <span>Mark Completed</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => requestCancelAndRestock(order)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50 cursor-pointer ml-auto"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancel & Restock</span>
                          </button>
                        </div>
                      </div>
                    ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 2: INVENTORY */}
      {activeTab === 'inventory' ? (
        <div className="space-y-5">
          <div className="p-3.5 rounded-xl bg-[#EAF8EC] border border-[#BBF7D0] text-xs text-[#14532D] flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Live Price, Stock &amp; Photo Editor:</strong> Tap the camera icon on any item to snap a new photo with your phone camera, or edit Price (₹) and Stock right in the table — customers see changes live immediately.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <input
                type="text"
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
                placeholder="Search item name (e.g. Brown Eggs)..."
                className="w-full sm:w-64 px-3.5 py-2 text-sm bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#0C831F]"
              />
              <select
                aria-label="Filter inventory by category"
                value={invCategory}
                onChange={(e) => setInvCategory(e.target.value)}
                className="px-3 py-2 text-xs font-semibold bg-white border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#0C831F]"
              >
                <option value="All">All Categories ({products.length})</option>
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setInvLowStockOnly((v) => !v)}
                className={`px-3 py-2 text-xs font-semibold rounded-xl border cursor-pointer whitespace-nowrap ${
                  invLowStockOnly
                    ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                    : 'bg-white border-[#D1D5DB] text-[#4B5563]'
                }`}
              >
                {invLowStockOnly ? 'Showing Low Stock Only' : `Low Stock (${lowStockCount})`}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleSeedStarter()}
                className="px-3.5 py-2 text-xs font-semibold text-[#374151] bg-white border border-[#D1D5DB] rounded-xl hover:bg-[#F9FAFB] cursor-pointer"
              >
                Load 24 Kiranam &amp; Grocery Items
              </button>
              <button
                type="button"
                onClick={openNewProductForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Grocery Item</span>
              </button>
            </div>
          </div>

          {showProductForm ? (
            <form
              ref={productFormRef}
              onSubmit={handleSaveProduct}
              className="bg-white border border-[#E5E7E1] rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#11181C]">
                  {editingProduct ? `Edit "${editingProduct.name}"` : 'Add New Grocery Item'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowProductForm(false)}
                  className="text-xs font-semibold text-[#6B7280] hover:text-[#11181C] cursor-pointer"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">Item Name</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g., Fresh Cow Milk"
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">Category</label>
                  <select
                    value={formCat}
                    onChange={(e) => setFormCat(e.target.value as ProductCategory)}
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg bg-white"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">
                    Pack / Unit
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    placeholder="e.g., 500 g or 1 L"
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">
                    Selling Price (₹)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">
                    MRP (optional ₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={formMrp}
                    onChange={(e) => setFormMrp(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#374151] mb-1">
                    Stock Count
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#374151] mb-1">
                    Custom Image URL (optional)
                  </label>
                  <input
                    type="url"
                    maxLength={500}
                    value={formImageUrl}
                    onChange={(e) => setFormImageUrl(e.target.value)}
                    placeholder="Leave blank to use camera photo or studio photography"
                    className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                  />
                </div>
              </div>

              {/* Phone Camera Capture Box */}
              <div className="p-3.5 rounded-xl bg-[#FAFAF8] border border-[#E4E9DF] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={
                      formPendingPhoto?.dataUrl ||
                      (editingProduct ? customProductImages[editingProduct.id] : undefined) ||
                      formImageUrl.trim() ||
                      CATEGORY_IMAGES[CATEGORY_TO_IMAGE_KEY[formCat]]
                    }
                    alt={formName || 'Item photo preview'}
                    referrerPolicy="no-referrer"
                    className="w-16 h-12 rounded-lg object-cover bg-[#F3F5F0] border border-[#E4E9DF] shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#11181C]">Item Photo</p>
                    <p className="text-[11px] text-[#64748B]">
                      {formPendingPhoto
                        ? `Captured photo ready (${formatPhotoSizeKb(formPendingPhoto.sizeBytes)})`
                        : editingProduct?.customImageVersion
                          ? 'Using custom captured photo'
                          : 'Capture directly with your phone camera'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPhotoTarget({ mode: 'form' })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] cursor-pointer whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{editingProduct?.customImageVersion || formPendingPhoto ? 'Change Photo' : 'Capture Photo'}</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">
                  Short Description (optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Fresh farm quality..."
                  className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowProductForm(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#4B5563] border border-[#D1D5DB] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#0C831F] rounded-lg hover:bg-[#096B19] disabled:opacity-50 cursor-pointer"
                >
                  {isSavingProduct ? 'Saving...' : 'Save Item'}
                </button>
              </div>
            </form>
          ) : null}

          {/* Inventory Table */}
          <div className="bg-white border border-[#E5E7E1] rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7E1] bg-[#FAFAF8] text-xs font-semibold text-[#6B7280]">
                  <th className="py-3 px-4">Item</th>
                  <th className="py-3 px-4">Unit</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4">Live Stock</th>
                  <th className="py-3 px-4">Visibility</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F1EC] text-sm">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#6B7280]">
                      No items found. Click &ldquo;Load 15 Starter Groceries&rdquo; or import from Google Sheets.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#FAFBF7]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setPhotoTarget({ mode: 'product', product: p })}
                            title={`Capture or change photo for ${p.name}`}
                            aria-label={`Change photo for ${p.name}`}
                            className="relative group w-12 h-10 rounded-lg overflow-hidden bg-[#F3F5F0] border border-[#E4E9DF] shrink-0 cursor-pointer"
                          >
                            <img
                              src={customProductImages[p.id] || p.imageUrl || CATEGORY_IMAGES[p.imageKey]}
                              alt={p.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute inset-0 bg-black/45 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity">
                              <Camera className="w-3.5 h-3.5" />
                            </span>
                          </button>
                          <div>
                            <p className="font-semibold text-[#11181C]">{p.name}</p>
                            <p className="text-xs text-[#6B7280]">{p.category}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#374151] whitespace-nowrap">{p.unit}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <InlineNumberCell
                          value={p.price}
                          prefix="₹"
                          allowDecimal
                          ariaLabel={`Price for ${p.name}`}
                          onCommit={async (nextPrice) => {
                            await setProductPriceExactByOwner(p.id, nextPrice);
                            setStatusNotice({
                              tone: 'ok',
                              text: `Updated "${p.name}" price to ₹${nextPrice} live on the storefront.`,
                            });
                          }}
                          inputClassName="w-20 text-left px-2 py-1 text-xs font-mono tabular-nums font-bold text-[#11181C] bg-white border border-[#D1D5DB] rounded focus:outline-none focus:border-[#0C831F]"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void adjustProductStockByOwner(p.id, -1)}
                            aria-label={`Decrease stock of ${p.name}`}
                            className="w-7 h-7 flex items-center justify-center rounded border border-[#D1D5DB] hover:bg-[#F3F4F1] cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <InlineNumberCell
                            value={p.stock}
                            ariaLabel={`Stock count for ${p.name}`}
                            onCommit={(val) => setProductStockExactByOwner(p.id, val)}
                            inputClassName={`w-14 text-center py-1 text-xs font-mono tabular-nums font-bold border border-[#D1D5DB] rounded focus:outline-none focus:border-[#0C831F] ${
                              p.stock === 0
                                ? 'text-[#B91C1C] bg-[#FEF2F2]'
                                : p.stock <= 5
                                  ? 'text-[#B45309] bg-[#FFFBEB]'
                                  : 'text-[#0C831F] bg-white'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => void adjustProductStockByOwner(p.id, 1)}
                            aria-label={`Increase stock of ${p.name}`}
                            className="w-7 h-7 flex items-center justify-center rounded border border-[#D1D5DB] hover:bg-[#F3F4F1] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void adjustProductStockByOwner(p.id, 10)}
                            className="px-2 py-1 text-[11px] font-mono font-semibold text-[#0C831F] bg-[#F0F9F1] rounded hover:bg-[#0C831F] hover:text-white transition-colors cursor-pointer"
                          >
                            +10
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => void toggleProductActiveByOwner(p.id, !p.isActive)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer ${
                            p.isActive
                              ? 'bg-[#F0F9F1] border-[#BBF7D0] text-[#0C831F]'
                              : 'bg-[#F3F4F1] border-[#E5E7E1] text-[#6B7280]'
                          }`}
                        >
                          {p.isActive ? 'Visible' : 'Hidden'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPhotoTarget({ mode: 'product', product: p })}
                          aria-label={`Capture photo for ${p.name}`}
                          title="Take photo with phone camera"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 mr-1 text-xs font-semibold text-[#0C831F] bg-[#EAF8EC] border border-[#BBF7D0] rounded-lg hover:bg-[#0C831F] hover:text-white transition-colors cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Photo</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditProductForm(p)}
                          aria-label={`Edit ${p.name}`}
                          className="p-1.5 text-[#4B5563] hover:text-[#11181C] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${p.name}`}
                          onClick={() =>
                            setConfirmState({
                              isOpen: true,
                              title: `Delete "${p.name}"?`,
                              description: 'This permanently removes this grocery item from your storefront.',
                              confirmLabel: 'Delete Item',
                              tone: 'danger',
                              action: async () => {
                                await deleteProductByOwner(p.id);
                                setStatusNotice({ tone: 'ok', text: `Deleted "${p.name}".` });
                              },
                            })
                          }
                          className="p-1.5 text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer ml-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Store Details Box */}
          <form
            onSubmit={handleSaveShopInfo}
            className="bg-white border border-[#E5E7E1] rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#11181C]">Shop Settings</h3>
                <p className="text-xs text-[#6B7280]">
                  Shown to customers on the storefront and pickup instructions.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={isShopOpenDraft}
                  onChange={(e) => setIsShopOpenDraft(e.target.checked)}
                  className="w-4 h-4 accent-[#0C831F]"
                />
                <span>{isShopOpenDraft ? 'Shop is Open for Orders' : 'Shop Temporarily Closed'}</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Shop Name</label>
                <input
                  type="text"
                  value={shopNameDraft}
                  onChange={(e) => setShopNameDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">
                  Pickup Address
                </label>
                <input
                  type="text"
                  value={pickupAddressDraft}
                  onChange={(e) => setPickupAddressDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1">Shop Hours</label>
                <input
                  type="text"
                  value={storeHoursDraft}
                  onChange={(e) => setStoreHoursDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="delivery-tax-percent"
                  className="block text-xs font-semibold text-[#374151] mb-1"
                >
                  Door Delivery Tax (%)
                </label>
                <input
                  id="delivery-tax-percent"
                  type="number"
                  min={0}
                  max={50}
                  step="0.1"
                  value={deliveryTaxDraft}
                  onChange={(e) => setDeliveryTaxDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono font-bold border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                />
              </div>
            </div>
            <p className="text-xs text-[#6B7280] tabular-nums">
              Example: On a ₹500 door delivery order,{' '}
              <span className="font-semibold text-[#11181C]">{parseTaxDraft()}%</span> tax adds{' '}
              <span className="font-semibold text-[#0C831F]">
                ₹{(500 * (parseTaxDraft() / 100)).toFixed(2)}
              </span>{' '}
              (total ₹{(500 + 500 * (parseTaxDraft() / 100)).toFixed(2)}). Shop pickup orders always have ₹0 tax.
            </p>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingShopInfo}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#11181C] rounded-lg hover:bg-[#1F2937] cursor-pointer"
              >
                {savingShopInfo ? 'Saving...' : 'Save Shop Details'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* TAB 3: GOOGLE SHEETS ONE-CLICK SYNC */}
      {activeTab === 'sheets' ? (
        <div className="bg-white border border-[#E5E7E1] rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-[#F0F9F1] text-[#0C831F]">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#11181C]">
                  Google Sheets 1-Click Inventory Sync
                </h3>
                <p className="text-sm text-[#4B5563] max-w-2xl">
                  Manage your prices and stock inside Google Sheets, then update your entire grocery website with a single click—or push decreased stock after customer orders back to your sheet.
                </p>
              </div>
            </div>

            {sheetsToken ? (
              <div className="flex items-center gap-3">
                <span className="text-xs text-[#0C831F] font-semibold">
                  Connected: {sheetsUserEmail || 'Google Sheets'}
                </span>
                <button
                  type="button"
                  onClick={() => void disconnectGoogleSheetsAuth()}
                  className="text-xs font-medium text-[#6B7280] hover:text-[#11181C] underline cursor-pointer"
                >
                  Disconnect
                </button>
              </div>
            ) : null}
          </div>

          {!sheetsToken ? (
            <div className="space-y-4">
              <div className="p-6 rounded-xl bg-[#FAFAF8] border border-[#E5E7E1] space-y-4">
                <div>
                  <p className="text-sm font-semibold text-[#11181C]">
                    Step 1: Connect your Google Sheets account
                  </p>
                  <p className="mt-1 text-xs text-[#4B5563]">
                    Sign in with Google ({OWNER_EMAIL}) to grant permission to read and update your grocery inventory spreadsheet.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] space-y-2 text-xs text-[#78350F]">
                  <p className="font-bold text-[#92400E]">
                    Seeing &ldquo;Google hasn’t verified this app / currently being tested&rdquo;? That is normal:
                  </p>
                  <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                    <li>
                      This app runs in private <span className="font-semibold">Testing mode</span> for your shop, so Google shows a developer-invite notice before connecting Google Sheets.
                    </li>
                    <li>
                      On that Google popup, click <span className="font-bold text-[#92400E]">Continue</span> (or click <span className="font-bold text-[#92400E]">Advanced</span> at bottom-left, then <span className="font-bold text-[#92400E]">Go to app (unsafe)</span>).
                    </li>
                    <li>
                      Tick the Google Sheets permission checkbox if shown and click <span className="font-bold text-[#92400E]">Continue</span>.
                    </li>
                  </ol>
                </div>

                <GoogleSignInButton
                  onClick={() => void handleConnectSheets()}
                  disabled={sheetsBusy}
                  label={sheetsBusy ? 'Connecting...' : 'Sign in with Google for Sheets'}
                />
              </div>

              {/* Zero-OAuth CSV Alternative */}
              <div className="p-5 rounded-xl bg-white border border-[#E5E7E1] flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <p className="text-sm font-bold text-[#11181C]">
                    Alternative: Upload CSV from Google Sheets (No Verification Needed)
                  </p>
                  <p className="text-xs text-[#4B5563]">
                    In Google Sheets, open <span className="font-semibold">File → Download → Comma Separated Values (.csv)</span> and upload it here to update prices and stock in 1 click without Google popup sign-in.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload CSV to Update Store</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => void handleCsvFileSelect(e)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const csv = generateSampleKiranamCsv();
                      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'sample_kiranam_inventory.csv';
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#374151] bg-[#FAFAF8] border border-[#D1D5DB] rounded-xl hover:bg-[#F3F4F1] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Sample CSV</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Link Existing or Create New */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="p-5 rounded-xl border border-[#E5E7E1] bg-[#FAFAF8] space-y-3">
                  <h4 className="text-sm font-bold text-[#11181C]">
                    Option A: Connect an Existing Google Sheet
                  </h4>
                  <p className="text-xs text-[#4B5563]">
                    Paste your Google Sheet link or Spreadsheet ID (columns: Name, Category, Unit, Price, Stock).
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={sheetUrlInput}
                      onChange={(e) => setSheetUrlInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className="flex-1 px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={sheetsBusy || !sheetUrlInput.trim()}
                      onClick={() => void handleLookupSheet()}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#11181C] rounded-lg hover:bg-[#1F2937] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      Connect Sheet
                    </button>
                  </div>

                  {detectedTabs.length > 0 ? (
                    <div className="pt-2">
                      <label className="block text-xs font-semibold text-[#374151] mb-1">
                        Select Worksheet Tab
                      </label>
                      <select
                        value={selectedTab}
                        onChange={(e) => {
                          const tab = e.target.value;
                          setSelectedTab(tab);
                          if (sheetsConfig?.spreadsheetId) {
                            void saveSheetsStoreConfig({
                              spreadsheetId: sheetsConfig.spreadsheetId,
                              spreadsheetTitle: detectedTitle || sheetsConfig.spreadsheetTitle,
                              sheetName: tab,
                              lastSyncedAt: sheetsConfig.lastSyncedAt,
                            });
                          }
                        }}
                        className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-lg"
                      >
                        {detectedTabs.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </div>

                <div className="p-5 rounded-xl border border-[#E5E7E1] bg-[#FAFAF8] flex flex-col justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-[#11181C]">
                      Option B: Create a Ready-to-Use Shop Sheet
                    </h4>
                    <p className="mt-1 text-xs text-[#4B5563]">
                      Don&apos;t have a sheet yet? Create a clean formatted Google Sheet populated with your current {products.length} shop items in one click.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={sheetsBusy}
                      onClick={requestCreateNewSheet}
                      className="w-fit inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0C831F] bg-white border border-[#0C831F]/40 rounded-lg hover:bg-[#0C831F] hover:text-white transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create New Inventory Sheet</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const csv = generateSampleKiranamCsv();
                        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'sample_kiranam_inventory.csv';
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="w-fit inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#374151] bg-white border border-[#D1D5DB] rounded-lg hover:bg-[#F9FAFB] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Sample Kiranam CSV</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Active Connected Sheet Actions */}
              {sheetsConfig?.spreadsheetId ? (
                <div className="p-5 rounded-xl border border-[#BBF7D0] bg-[#F0F9F1] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#0C831F]">Linked Spreadsheet</p>
                      <p className="text-base font-bold text-[#11181C]">
                        {sheetsConfig.spreadsheetTitle || sheetsConfig.spreadsheetId} · Tab:{' '}
                        <span className="font-mono">{selectedTab || sheetsConfig.sheetName}</span>
                      </p>
                      {sheetsConfig.lastSyncedAt ? (
                        <p className="text-xs text-[#4B5563]">
                          Last synced: {sheetsConfig.lastSyncedAt}
                        </p>
                      ) : null}
                    </div>
                    <a
                      href={`https://docs.google.com/spreadsheets/d/${sheetsConfig.spreadsheetId}/edit`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C831F] hover:underline"
                    >
                      <span>Open in Google Sheets</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={sheetsBusy}
                      onClick={() => void requestPullFromSheet()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>1-Click Update Website from Sheet</span>
                    </button>

                    <button
                      type="button"
                      disabled={sheetsBusy}
                      onClick={requestPushToSheet}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#11181C] bg-white border border-[#D1D5DB] rounded-xl hover:bg-[#F9FAFB] disabled:opacity-50 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Push Live Stock to Sheet</span>
                    </button>

                    <button
                      type="button"
                      disabled={sheetsBusy}
                      onClick={() => void handleLookupSheet()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#4B5563] hover:text-[#11181C] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh Tabs</span>
                    </button>
                  </div>

                  <label className="pt-3 border-t border-[#BBF7D0] flex items-center gap-2.5 text-xs text-[#11181C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoSyncSheet}
                      onChange={(e) => setAutoSyncSheet(e.target.checked)}
                      className="w-4 h-4 accent-[#0C831F]"
                    />
                    <span>
                      <span className="font-semibold">Auto-sync price &amp; stock edits from Google Sheet (every 20s)</span>
                      <span className="text-[#4B5563]"> — keep this dashboard open while editing your Sheet to reflect updates automatically.</span>
                    </span>
                  </label>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      <CameraPhotoModal
        isOpen={Boolean(photoTarget)}
        productName={
          photoTarget?.mode === 'product'
            ? photoTarget.product.name
            : formName.trim() || editingProduct?.name || 'New Grocery Item'
        }
        currentSrc={
          photoTarget?.mode === 'product'
            ? customProductImages[photoTarget.product.id] ||
              photoTarget.product.imageUrl ||
              CATEGORY_IMAGES[photoTarget.product.imageKey]
            : formPendingPhoto?.dataUrl ||
              (editingProduct ? customProductImages[editingProduct.id] : undefined) ||
              formImageUrl.trim() ||
              CATEGORY_IMAGES[CATEGORY_TO_IMAGE_KEY[formCat]]
        }
        hasCustomPhoto={
          photoTarget?.mode === 'product'
            ? Boolean(photoTarget.product.customImageVersion)
            : Boolean(formPendingPhoto || editingProduct?.customImageVersion)
        }
        onClose={() => setPhotoTarget(null)}
        onSave={handleSaveCapturedPhoto}
        onReset={handleResetCapturedPhoto}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmState?.isOpen)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel}
        tone={confirmState?.tone}
        isBusy={confirmBusy}
        onConfirm={() => void runConfirmedAction()}
        onCancel={() => setConfirmState(null)}
      />
    </section>
  );
};
