import React, { useState } from 'react';
import { ArrowLeft, ShieldCheck, Trash2, CheckCircle2 } from 'lucide-react';
import type { StorePublicConfig } from '../types';

interface PrivacyPolicyViewProps {
  storeConfig: StorePublicConfig | null;
  hasLocalData: boolean;
  onClearLocalData: () => Promise<void>;
  onBackToStore: () => void;
}

export const PrivacyPolicyView: React.FC<PrivacyPolicyViewProps> = ({
  storeConfig,
  hasLocalData,
  onClearLocalData,
  onBackToStore,
}) => {
  const [clearing, setClearing] = useState(false);
  const [cleared, setCleared] = useState(false);
  const shopName = storeConfig?.storeName || 'FreshBasket';
  const shopAddress = storeConfig?.pickupAddress || 'Shop 14, Main Market Lane, Ground Floor';

  const handleClear = async () => {
    setClearing(true);
    try {
      await onClearLocalData();
      setCleared(true);
    } finally {
      setClearing(false);
    }
  };

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <button
        type="button"
        onClick={onBackToStore}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0C831F] hover:underline cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Store</span>
      </button>

      <article className="bg-white border border-[#E5E7E1] rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EAF8EC] text-[#0C831F] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#11181C]">Privacy Policy &amp; Data Safety</h1>
            <p className="text-xs text-[#6B7280] mt-0.5">
              {shopName} · Effective Date: December 2026
            </p>
          </div>
        </div>

        <div className="space-y-5 text-sm text-[#374151] leading-relaxed">
          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-[#11181C]">1. Information We Collect</h2>
            <p>
              When you place a grocery order through {shopName}, we collect only the details needed to pack and fulfill your order: your name, mobile number, delivery or street address (optional landmark), and ordered items. If you voluntarily choose Google Sign-In, we also receive your verified email address and basic profile identifier to sync your orders across devices.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-[#11181C]">2. How We Use Your Information</h2>
            <p>
              Your details are used strictly to process your grocery order, calculate applicable door delivery tax, notify you of order approval or pickup/delivery readiness, and allow the shopkeeper to contact you if an item is unavailable. We do not sell, rent, or share your personal details with third-party advertisers.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-[#11181C]">3. Camera &amp; Photo Usage (Admin Only)</h2>
            <p>
              Camera access is used solely by the authorized store administrator inside the protected Admin Dashboard to capture or upload product catalog photos. Customer accounts are never asked for camera access.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-[#11181C]">4. Data Storage &amp; Security</h2>
            <p>
              Order records and store inventory are stored in Google Cloud Firestore with role-based security rules. Personal details (name, phone number, and address) are isolated so only the authorized shop administrator and the signed-in Google account owner can read them.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-[#11181C]">5. Data Retention &amp; Deletion</h2>
            <p>
              You can clear your saved mobile number, delivery address, and login session from this device at any time using the button below. To request permanent deletion of past order records held by the shop, please visit or contact {shopName} at <span className="font-medium text-[#11181C]">{shopAddress}</span>.
            </p>
          </section>
        </div>

        <div className="pt-4 border-t border-[#F0F1EC] flex flex-wrap items-center justify-between gap-3">
          {cleared ? (
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#0C831F]">
              <CheckCircle2 className="w-4 h-4" />
              <span>Your saved details on this device have been cleared.</span>
            </div>
          ) : (
            <p className="text-xs text-[#6B7280]">
              {hasLocalData
                ? 'Clear your saved mobile number, address, and session from this device.'
                : 'No personal details are currently saved on this device.'}
            </p>
          )}
          <button
            type="button"
            disabled={clearing || (!hasLocalData && !cleared)}
            onClick={() => void handleClear()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{clearing ? 'Clearing...' : 'Delete My Saved Data'}</span>
          </button>
        </div>
      </article>
    </section>
  );
};
