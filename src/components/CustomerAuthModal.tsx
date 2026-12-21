import React, { useEffect, useMemo, useState } from 'react';
import { X, AlertCircle, Smartphone } from 'lucide-react';
import { auth } from '../firebase';
import { getCustomerProfileOnce, saveCustomerProfile } from '../services/storeService';
import { saveMobileSession } from '../services/mobileSessionService';
import {
  BLUEPRINT_LIMITS,
  isAdminAccount,
  type MobileCustomerSession,
} from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';

interface CustomerAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingMobileSession?: MobileCustomerSession | null;
  onMobileLogin: (session: MobileCustomerSession) => void;
  onGoogleSignIn: () => Promise<void>;
  onSuccess?: () => void;
}

const COUNTRY_CODES = [
  { code: '+91', label: 'India (+91)' },
  { code: '+1', label: 'US / CA (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+65', label: 'Singapore (+65)' },
] as const;

export function formatE164Phone(countryCode: string, rawInput: string): string {
  const trimmed = rawInput.trim();
  if (trimmed.startsWith('+')) {
    return `+${trimmed.replace(/\D/g, '')}`;
  }
  let digits = trimmed.replace(/\D/g, '');
  digits = digits.replace(/^0+/, '');
  const ccDigits = countryCode.replace(/\D/g, '');
  if (ccDigits === '91' && digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (ccDigits === '1' && digits.length === 11 && digits.startsWith('1')) {
    digits = digits.slice(1);
  }
  return `${countryCode}${digits}`;
}

export const CustomerAuthModal: React.FC<CustomerAuthModalProps> = ({
  isOpen,
  onClose,
  existingMobileSession,
  onMobileLogin,
  onGoogleSignIn,
  onSuccess,
}) => {
  const [step, setStep] = useState<'mobile' | 'google_profile'>('mobile');
  const [name, setName] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [shopOrLandmark, setShopOrLandmark] = useState('');
  const [address, setAddress] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const formattedPhone = useMemo(
    () => formatE164Phone(countryCode, phoneDigits),
    [countryCode, phoneDigits]
  );

  useEffect(() => {
    if (!isOpen) {
      setStep('mobile');
      setErrorMsg(null);
      setIsBusy(false);
      return;
    }
    if (existingMobileSession) {
      setName(existingMobileSession.name);
      const matched = COUNTRY_CODES.find((c) => existingMobileSession.phone.startsWith(c.code));
      if (matched) {
        setCountryCode(matched.code);
        setPhoneDigits(existingMobileSession.phone.slice(matched.code.length));
      } else {
        setPhoneDigits(existingMobileSession.phone);
      }
      setShopOrLandmark(existingMobileSession.shopOrLandmark || '');
      setAddress(existingMobileSession.address);
    }
  }, [isOpen, existingMobileSession]);

  if (!isOpen) return null;

  const validateDetails = (): string | null => {
    const digitCount = formattedPhone.replace(/\D/g, '').length;
    if (name.trim().length < 1) {
      return 'Please enter your full name.';
    }
    if (digitCount < 8 || digitCount > 15) {
      return 'Please enter a valid mobile number so the shopkeeper can contact you.';
    }
    if (address.trim().length < BLUEPRINT_LIMITS.ADDRESS_MIN) {
      return 'Please enter your delivery or street address.';
    }
    return null;
  };

  const handleMobileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const validationErr = validateDetails();
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    const session = saveMobileSession({
      name: name.trim(),
      phone: formattedPhone,
      address: address.trim(),
      shopOrLandmark: shopOrLandmark.trim(),
    });
    onMobileLogin(session);
    onSuccess?.();
    onClose();
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setIsBusy(true);
    try {
      await onGoogleSignIn();
      const currentUser = auth.currentUser;
      if (!currentUser) {
        onClose();
        return;
      }
      if (isAdminAccount(currentUser)) {
        onSuccess?.();
        onClose();
        return;
      }
      const existingProfile = await getCustomerProfileOnce(currentUser.uid);
      if (existingProfile) {
        onSuccess?.();
        onClose();
        return;
      }
      if (!name && currentUser.displayName) {
        setName(currentUser.displayName);
      }
      setStep('google_profile');
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (!rawMsg.includes('popup-closed-by-user')) {
        setErrorMsg(rawMsg || 'Google login failed. Please try again or use Mobile Number login.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveGoogleProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setStep('mobile');
      return;
    }
    const validationErr = validateDetails();
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    setIsBusy(true);
    try {
      await saveCustomerProfile({
        uid: currentUser.uid,
        name: name.trim(),
        phone: formattedPhone,
        address: address.trim(),
        shopOrLandmark: shopOrLandmark.trim(),
      });
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not save your details. Please try again.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-auth-title"
    >
      <div className="w-full max-w-md max-h-[92vh] flex flex-col bg-white border border-[#E5E7E1] rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5E7E1] flex items-center justify-between shrink-0">
          <div>
            <h2 id="customer-auth-title" className="text-lg font-bold text-[#11181C]">
              {step === 'mobile' ? 'Customer Login' : 'Enter Your Details'}
            </h2>
            <p className="text-xs text-[#6B7280]">
              {step === 'mobile'
                ? 'Login directly with your mobile number — no OTP required'
                : 'Saved once so future orders auto-fill'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close login modal"
            className="p-2 rounded-lg text-[#4B5563] hover:bg-[#F3F4F1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Banner */}
        {errorMsg ? (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2 text-xs text-[#991B1B] shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        <div className="p-6 space-y-4 overflow-y-auto">
          {step === 'mobile' ? (
            <>
              <form onSubmit={handleMobileSubmit} className="space-y-3.5">
                <div className="p-3 rounded-xl bg-[#F0F9F1] border border-[#BBF7D0] flex items-start gap-2.5">
                  <Smartphone className="w-4 h-4 text-[#0C831F] shrink-0 mt-0.5" />
                  <p className="text-xs text-[#11181C] leading-relaxed">
                    Enter your mobile number and delivery details below to order instantly — no OTP or password needed.
                  </p>
                </div>

                <div>
                  <label htmlFor="m-phone" className="block text-xs font-semibold text-[#374151] mb-1">
                    Mobile Number
                  </label>
                  <div className="flex gap-2">
                    <select
                      aria-label="Country code"
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      className="px-2.5 py-2.5 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                    <input
                      id="m-phone"
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={16}
                      value={phoneDigits}
                      onChange={(e) => setPhoneDigits(e.target.value)}
                      placeholder="9876543210"
                      className="flex-1 px-3.5 py-2.5 text-sm font-mono border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="m-name" className="block text-xs font-semibold text-[#374151] mb-1">
                    Your Name
                  </label>
                  <input
                    id="m-name"
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.NAME_MAX}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                  />
                </div>

                <div>
                  <label htmlFor="m-shop" className="block text-xs font-semibold text-[#374151] mb-1">
                    Shop / Building Name (optional)
                  </label>
                  <input
                    id="m-shop"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.SHOP_LANDMARK_MAX}
                    value={shopOrLandmark}
                    onChange={(e) => setShopOrLandmark(e.target.value)}
                    placeholder="e.g., Sri Sai Apartments or Near Main Temple"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                  />
                </div>

                <div>
                  <label htmlFor="m-address" className="block text-xs font-semibold text-[#374151] mb-1">
                    Delivery / Street Address
                  </label>
                  <textarea
                    id="m-address"
                    required
                    rows={2}
                    minLength={BLUEPRINT_LIMITS.ADDRESS_MIN}
                    maxLength={BLUEPRINT_LIMITS.ADDRESS_MAX}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="House/Shop no., street name, area"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] disabled:opacity-50 cursor-pointer"
                >
                  Login with Mobile Number
                </button>
              </form>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-[#E5E7E1]" />
                <span className="text-[11px] font-medium text-[#6B7280] uppercase">or</span>
                <div className="h-px flex-1 bg-[#E5E7E1]" />
              </div>

              <div className="space-y-1.5">
                <GoogleSignInButton
                  onClick={() => void handleGoogleLogin()}
                  disabled={isBusy}
                  label={isBusy ? 'Signing in...' : 'Continue with Google'}
                  className="w-full"
                />
                <p className="text-[11px] text-center text-[#6B7280]">
                  Optional: Use Google to sync your order history across devices.
                </p>
              </div>
            </>
          ) : (
            <form onSubmit={handleSaveGoogleProfile} className="space-y-3.5">
              <div>
                <label htmlFor="c-name" className="block text-xs font-semibold text-[#374151] mb-1">
                  Your Name
                </label>
                <input
                  id="c-name"
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.NAME_MAX}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                />
              </div>

              <div>
                <label htmlFor="c-phone" className="block text-xs font-semibold text-[#374151] mb-1">
                  Mobile Number
                </label>
                <div className="flex gap-2">
                  <select
                    aria-label="Country code"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="px-2.5 py-2.5 text-sm bg-white border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                  <input
                    id="c-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={16}
                    value={phoneDigits}
                    onChange={(e) => setPhoneDigits(e.target.value)}
                    placeholder="9876543210"
                    className="flex-1 px-3.5 py-2.5 text-sm font-mono border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="c-shop" className="block text-xs font-semibold text-[#374151] mb-1">
                  Shop / Building Name (optional)
                </label>
                <input
                  id="c-shop"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.SHOP_LANDMARK_MAX}
                  value={shopOrLandmark}
                  onChange={(e) => setShopOrLandmark(e.target.value)}
                  placeholder="e.g., Sri Sai Apartments or Near Main Temple"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                />
              </div>

              <div>
                <label htmlFor="c-address" className="block text-xs font-semibold text-[#374151] mb-1">
                  Delivery / Street Address
                </label>
                <textarea
                  id="c-address"
                  required
                  rows={2}
                  minLength={BLUEPRINT_LIMITS.ADDRESS_MIN}
                  maxLength={BLUEPRINT_LIMITS.ADDRESS_MAX}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="House/Shop no., street name, area"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] disabled:opacity-50 cursor-pointer"
              >
                {isBusy ? 'Saving...' : 'Save Details & Continue'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
