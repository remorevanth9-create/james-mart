import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Phone,
  ShieldCheck,
  AlertCircle,
  ArrowLeft,
  RefreshCw,
  Copy,
  Check,
  MapPin,
} from 'lucide-react';
import {
  auth,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  type ConfirmationResult,
} from '../firebase';
import { getCustomerProfileOnce, saveCustomerProfile } from '../services/storeService';
import { BLUEPRINT_LIMITS, OWNER_EMAIL } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';

interface CustomerAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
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
  // Strip leading trunk zero(s) commonly typed in India/UK (e.g., 09876543210 -> 9876543210)
  digits = digits.replace(/^0+/, '');
  const ccDigits = countryCode.replace(/\D/g, '');
  // Avoid duplicating country code if the user already typed e.g. 919876543210 with +91 selected
  if (ccDigits === '91' && digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (ccDigits === '1' && digits.length === 11 && digits.startsWith('1')) {
    digits = digits.slice(1);
  }
  return `${countryCode}${digits}`;
}

interface ParsedOtpError {
  code?: string;
  title: string;
  detail: string;
  showDomainCopy?: boolean;
  showNewTabHint?: boolean;
  suggestGoogleFallback?: boolean;
}

function parseFirebaseOtpError(err: unknown, hostname: string): ParsedOtpError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const msg = err instanceof Error ? err.message : String(err);
  const combined = `${code} ${msg}`.toLowerCase();

  if (combined.includes('billing-not-enabled')) {
    return {
      code: code || 'auth/billing-not-enabled',
      title: 'Firebase SMS Billing Not Enabled',
      detail:
        'Firebase stopped allowing real SMS OTPs on the free Spark plan. To send real SMS to customers, upgrade project "dependable-poet-smzf6" to Blaze (pay-as-you-go) in Firebase Console. For free testing, add a test phone number in Firebase Console → Authentication → Sign-in method → Phone, OR use Google Login below (still saves phone & address).',
      suggestGoogleFallback: true,
    };
  }

  if (combined.includes('operation-not-allowed')) {
    return {
      code: code || 'auth/operation-not-allowed',
      title: 'Phone Sign-In Not Enabled in Firebase',
      detail:
        'Enable the Phone provider in Firebase Console (project "dependable-poet-smzf6") under Authentication → Sign-in method → Phone, or use Google Login below.',
      suggestGoogleFallback: true,
    };
  }

  if (combined.includes('unauthorized-domain') || combined.includes('app-not-authorized')) {
    return {
      code: code || 'auth/unauthorized-domain',
      title: 'Website Domain Not Authorized for OTP',
      detail: `Add "${hostname}" under Firebase Console → Authentication → Settings → Authorized domains for project "dependable-poet-smzf6".`,
      showDomainCopy: true,
      suggestGoogleFallback: true,
    };
  }

  if (
    combined.includes('captcha-check-failed') ||
    combined.includes('invalid-app-credential') ||
    combined.includes('missing-client-identifier') ||
    combined.includes('recaptcha')
  ) {
    return {
      code: code || 'auth/captcha-check-failed',
      title: 'reCAPTCHA Verification Rejected by Firebase',
      detail: `Either "${hostname}" needs to be added under Firebase Console → Authentication → Settings → Authorized domains, OR browser iframe cookie restrictions blocked reCAPTCHA. Try opening the app in a new tab or use Google Login below.`,
      showDomainCopy: true,
      showNewTabHint: true,
      suggestGoogleFallback: true,
    };
  }

  if (combined.includes('invalid-phone-number') || combined.includes('too-short') || combined.includes('too-long')) {
    return {
      code: code || 'auth/invalid-phone-number',
      title: 'Invalid Mobile Number Format',
      detail:
        'Please enter a valid 10-digit mobile number (without extra zeros) and confirm the country code matches.',
    };
  }

  if (combined.includes('too-many-requests') || combined.includes('quota-exceeded')) {
    return {
      code: code || 'auth/too-many-requests',
      title: 'Too Many OTP Attempts',
      detail:
        'SMS requests for this number or project are temporarily rate-limited by Firebase. Wait a few minutes or sign in with Google below.',
      suggestGoogleFallback: true,
    };
  }

  if (combined.includes('network-request-failed')) {
    return {
      code: code || 'auth/network-request-failed',
      title: 'Network Error Requesting OTP',
      detail: 'Please check your internet connection and try again.',
    };
  }

  return {
    code: code || undefined,
    title: 'Could Not Send OTP',
    detail: msg || 'Unexpected Firebase authentication error. Please try again or use Google Login.',
    showNewTabHint: true,
    suggestGoogleFallback: true,
  };
}

export const CustomerAuthModal: React.FC<CustomerAuthModalProps> = ({
  isOpen,
  onClose,
  onGoogleSignIn,
  onSuccess,
}) => {
  const [authTab, setAuthTab] = useState<'phone' | 'google'>('google');
  const [name, setName] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [shopOrLandmark, setShopOrLandmark] = useState('');
  const [address, setAddress] = useState('');

  const [otpStep, setOtpStep] = useState<'form' | 'verify'>('form');
  const [otpCode, setOtpCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);

  const [googleStep, setGoogleStep] = useState<'signin' | 'profile'>('signin');

  const [captchaStatus, setCaptchaStatus] = useState<'loading' | 'ready' | 'solved' | 'used' | 'error'>('loading');
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  const [errorInfo, setErrorInfo] = useState<ParsedOtpError | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const recaptchaHostRef = useRef<HTMLDivElement | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  const currentHostname =
    typeof window !== 'undefined' ? window.location.hostname : 'localhost';

  const formattedPhone = useMemo(
    () => formatE164Phone(countryCode, phoneDigits),
    [countryCode, phoneDigits]
  );

  const clearRecaptcha = useCallback(() => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // ignore widget disposal errors
      }
      recaptchaVerifierRef.current = null;
    }
    if (recaptchaHostRef.current) {
      recaptchaHostRef.current.innerHTML = '';
    }
  }, []);

  // Reset modal state whenever closed
  useEffect(() => {
    if (!isOpen) {
      clearRecaptcha();
      setAuthTab('google');
      setOtpStep('form');
      setGoogleStep('signin');
      setOtpCode('');
      setConfirmationResult(null);
      setErrorInfo(null);
      setCaptchaStatus('loading');
      setCopiedDomain(false);
    }
  }, [isOpen, clearRecaptcha]);

  // Mount and render visible reCAPTCHA widget cleanly whenever on Phone form step
  useEffect(() => {
    if (!isOpen || authTab !== 'phone' || otpStep !== 'form') {
      clearRecaptcha();
      return;
    }

    let cancelled = false;
    const mountCaptcha = async () => {
      clearRecaptcha();
      setCaptchaStatus('loading');

      // Wait one animation frame to ensure host container is mounted in DOM
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (cancelled || !recaptchaHostRef.current) return;

      try {
        const widgetDiv = document.createElement('div');
        recaptchaHostRef.current.appendChild(widgetDiv);

        const verifier = new RecaptchaVerifier(auth, widgetDiv, {
          size: 'normal',
          callback: () => {
            if (!cancelled) {
              setCaptchaStatus('solved');
              setErrorInfo(null);
            }
          },
          'expired-callback': () => {
            if (!cancelled) {
              setCaptchaStatus('ready');
            }
          },
          'error-callback': () => {
            if (!cancelled) {
              setCaptchaStatus('error');
              setErrorInfo({
                title: 'reCAPTCHA Security Widget Failed to Load',
                detail: `Check that "${currentHostname}" is in Firebase Console → Authentication → Settings → Authorized domains, then reload the check.`,
                showDomainCopy: true,
                suggestGoogleFallback: true,
              });
            }
          },
        });

        recaptchaVerifierRef.current = verifier;
        await verifier.render();
        if (!cancelled) {
          setCaptchaStatus((prev) => (prev === 'solved' ? 'solved' : 'ready'));
        }
      } catch (err) {
        if (!cancelled) {
          setCaptchaStatus('error');
          setErrorInfo(parseFirebaseOtpError(err, currentHostname));
        }
      }
    };

    void mountCaptcha();

    return () => {
      cancelled = true;
      clearRecaptcha();
    };
  }, [isOpen, authTab, otpStep, captchaNonce, clearRecaptcha, currentHostname]);

  if (!isOpen) return null;

  const handleCopyDomain = async () => {
    try {
      await navigator.clipboard.writeText(currentHostname);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Clipboard blocked in restricted frame; user can still select text
    }
  };

  const handleReloadCaptcha = () => {
    setErrorInfo(null);
    setCaptchaNonce((n) => n + 1);
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorInfo(null);

    const digitCount = formattedPhone.replace(/\D/g, '').length;
    if (name.trim().length < 1) {
      setErrorInfo({ title: 'Name Required', detail: 'Please enter your full name.' });
      return;
    }
    if (digitCount < 8 || digitCount > 15) {
      setErrorInfo({
        title: 'Invalid Mobile Number',
        detail: 'Please enter a valid 10-digit mobile number.',
      });
      return;
    }
    if (address.trim().length < BLUEPRINT_LIMITS.ADDRESS_MIN) {
      setErrorInfo({
        title: 'Address Required',
        detail: 'Please enter your delivery or neighborhood address.',
      });
      return;
    }
    if (!recaptchaVerifierRef.current || captchaStatus === 'loading') {
      setErrorInfo({
        title: 'Security Check Loading',
        detail: 'Please wait a moment for the reCAPTCHA box to load, then tick "I\'m not a robot".',
      });
      return;
    }
    if (captchaStatus === 'used') {
      setErrorInfo({
        title: 'Security Check Reset Required',
        detail: 'Click "Reset Security Check" below, tick "I\'m not a robot", and try again.',
      });
      return;
    }
    if (captchaStatus !== 'solved') {
      setErrorInfo({
        title: 'Complete Security Check',
        detail: 'Please tick the "I\'m not a robot" box before clicking Send Confirming OTP.',
      });
      return;
    }

    setIsBusy(true);
    try {
      const result = await signInWithPhoneNumber(
        auth,
        formattedPhone,
        recaptchaVerifierRef.current
      );
      setConfirmationResult(result);
      setOtpStep('verify');
    } catch (err: unknown) {
      setErrorInfo(parseFirebaseOtpError(err, currentHostname));
      // Mark single-use token as consumed WITHOUT wiping the UI in an endless loop
      clearRecaptcha();
      setCaptchaStatus('used');
    } finally {
      setIsBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorInfo(null);
    if (!confirmationResult) {
      setErrorInfo({
        title: 'OTP Session Expired',
        detail: 'Please go back and request a new OTP.',
      });
      setOtpStep('form');
      return;
    }
    const cleanOtp = otpCode.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorInfo({
        title: 'Enter 6-Digit Code',
        detail: 'Please enter the full 6-digit OTP sent to your mobile number.',
      });
      return;
    }

    setIsBusy(true);
    try {
      const cred = await confirmationResult.confirm(cleanOtp);
      await saveCustomerProfile({
        uid: cred.user.uid,
        name: name.trim(),
        phone: formattedPhone,
        address: address.trim(),
        shopOrLandmark: shopOrLandmark.trim(),
      });
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (rawMsg.includes('invalid-verification-code')) {
        setErrorInfo({
          title: 'Incorrect OTP',
          detail: 'That 6-digit code does not match. Please double-check your SMS and try again.',
        });
      } else if (rawMsg.includes('code-expired')) {
        setErrorInfo({
          title: 'OTP Expired',
          detail: 'This code has expired. Please go back and request a fresh OTP.',
        });
      } else {
        setErrorInfo({
          title: 'Verification Failed',
          detail: rawMsg || 'Could not verify code. Please try again.',
        });
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorInfo(null);
    setIsBusy(true);
    try {
      await onGoogleSignIn();
      const currentUser = auth.currentUser;
      if (!currentUser) {
        onClose();
        return;
      }
      if (currentUser.email === OWNER_EMAIL && currentUser.emailVerified) {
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
      // Pre-fill any details the user already typed on the Phone tab
      if (!name && currentUser.displayName) {
        setName(currentUser.displayName);
      }
      setGoogleStep('profile');
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (!rawMsg.includes('popup-closed-by-user')) {
        setErrorInfo({
          title: 'Google Sign-In Failed',
          detail: rawMsg || 'Please try again.',
        });
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveGoogleCustomerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorInfo(null);
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setGoogleStep('signin');
      return;
    }

    const digitCount = formattedPhone.replace(/\D/g, '').length;
    if (name.trim().length < 1) {
      setErrorInfo({ title: 'Name Required', detail: 'Please enter your full name.' });
      return;
    }
    if (digitCount < 8 || digitCount > 15) {
      setErrorInfo({
        title: 'Mobile Number Required',
        detail: 'Please enter a valid mobile number so the shopkeeper can confirm your order.',
      });
      return;
    }
    if (address.trim().length < BLUEPRINT_LIMITS.ADDRESS_MIN) {
      setErrorInfo({
        title: 'Address Required',
        detail: 'Please enter your delivery or shop address.',
      });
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
      setErrorInfo({
        title: 'Could Not Save Profile',
        detail: err instanceof Error ? err.message : 'Please check your details and try again.',
      });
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
              Customer Login
            </h2>
            <p className="text-xs text-[#6B7280]">
              Verify with Google and confirm your mobile number &amp; address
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

        {/* Auth Method Tabs */}
        {googleStep === 'signin' && otpStep === 'form' ? (
          <div className="px-6 pt-4 shrink-0">
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3F4F1] rounded-xl border border-[#E5E7E1]">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('google');
                  setErrorInfo(null);
                }}
                className={`py-2 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  authTab === 'google'
                    ? 'bg-white text-[#11181C] shadow-xs'
                    : 'text-[#4B5563] hover:text-[#11181C]'
                }`}
              >
                Google + Phone (Instant)
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('phone');
                  setErrorInfo(null);
                }}
                className={`py-2 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  authTab === 'phone'
                    ? 'bg-white text-[#11181C] shadow-xs'
                    : 'text-[#4B5563] hover:text-[#11181C]'
                }`}
              >
                SMS OTP (If Enabled)
              </button>
            </div>
          </div>
        ) : null}

        {/* Pinned Top Error Banner — always visible without scrolling */}
        {errorInfo ? (
          <div className="mx-6 mt-4 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] space-y-2 text-xs text-[#991B1B] shrink-0 max-h-48 overflow-y-auto">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="font-bold">
                  {errorInfo.title}
                  {errorInfo.code ? (
                    <span className="ml-1.5 font-mono text-[10px] font-normal px-1.5 py-0.5 rounded bg-white border border-[#FECACA]">
                      {errorInfo.code}
                    </span>
                  ) : null}
                </p>
                <p className="leading-relaxed text-[#7F1D1D]">{errorInfo.detail}</p>
              </div>
            </div>

            {errorInfo.showDomainCopy ? (
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#FECACA]">
                <code className="text-[11px] font-mono text-[#7F1D1D] truncate">
                  {currentHostname}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyDomain()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#FECACA] text-[#991B1B] font-semibold shrink-0 cursor-pointer"
                >
                  {copiedDomain ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy Domain</span>
                    </>
                  )}
                </button>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-1">
              {errorInfo.suggestGoogleFallback && authTab === 'phone' ? (
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('google');
                    setErrorInfo(null);
                  }}
                  className="flex-1 py-2 px-3 rounded-lg bg-white border border-[#FECACA] font-semibold text-[#11181C] hover:bg-[#FAFAF8] cursor-pointer whitespace-nowrap"
                >
                  Use Google Login (saves Phone &amp; Address)
                </button>
              ) : null}
              {errorInfo.showNewTabHint && typeof window !== 'undefined' ? (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2 px-3 rounded-lg bg-white border border-[#FECACA] font-semibold text-[#11181C] hover:bg-[#FAFAF8] text-center whitespace-nowrap"
                >
                  Open in New Tab
                </a>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="p-6 space-y-4 overflow-y-auto">
          {authTab === 'phone' ? (
            otpStep === 'form' ? (
              <form onSubmit={handleSendOtp} className="space-y-3.5">
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-semibold text-[#374151] mb-1">
                    Your Name
                  </label>
                  <input
                    id="auth-name"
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
                  <label htmlFor="auth-phone" className="block text-xs font-semibold text-[#374151] mb-1">
                    Mobile Number (for OTP)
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
                      id="auth-phone"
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
                  {phoneDigits.trim().length > 0 ? (
                    <p className="mt-1 text-[11px] text-[#6B7280] font-mono">
                      OTP will be sent to {formattedPhone}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="auth-shop" className="block text-xs font-semibold text-[#374151] mb-1">
                    Shop / Building Name (optional)
                  </label>
                  <input
                    id="auth-shop"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.SHOP_LANDMARK_MAX}
                    value={shopOrLandmark}
                    onChange={(e) => setShopOrLandmark(e.target.value)}
                    placeholder="e.g., Sri Sai Apartments or Near Main Temple"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                  />
                </div>

                <div>
                  <label htmlFor="auth-address" className="block text-xs font-semibold text-[#374151] mb-1">
                    Delivery / Street Address
                  </label>
                  <textarea
                    id="auth-address"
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

                {/* Visible reCAPTCHA Security Box */}
                <div className="p-3 rounded-xl bg-[#FAFAF8] border border-[#E5E7E1] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#374151]">
                      Security Check
                    </span>
                    <button
                      type="button"
                      onClick={handleReloadCaptcha}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0C831F] hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Reset Security Check</span>
                    </button>
                  </div>
                  {captchaStatus === 'used' ? (
                    <div className="py-3 px-3 rounded-lg bg-white border border-[#E5E7E1] text-center space-y-2">
                      <p className="text-xs text-[#4B5563]">
                        Previous security check was used. Review the notice above before trying again.
                      </p>
                      <button
                        type="button"
                        onClick={handleReloadCaptcha}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0C831F] bg-[#F0F9F1] rounded-lg hover:bg-[#DCFCE7] cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Reset Security Check</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <div
                        ref={recaptchaHostRef}
                        className="min-h-[78px] flex items-center justify-center overflow-x-auto"
                      />
                      {captchaStatus === 'loading' ? (
                        <p className="text-[11px] text-center text-[#6B7280]">
                          Loading reCAPTCHA verification...
                        </p>
                      ) : null}
                    </>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  <span>{isBusy ? 'Sending OTP...' : 'Send Confirming OTP'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#F0F9F1] border border-[#BBF7D0] flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-[#0C831F] shrink-0 mt-0.5" />
                  <div className="text-xs text-[#11181C]">
                    <p className="font-semibold">Confirming OTP sent to {formattedPhone}</p>
                    <p className="mt-0.5 text-[#4B5563]">
                      Enter the 6-digit code from SMS to verify your number and save your address.
                    </p>
                  </div>
                </div>

                <div>
                  <label htmlFor="auth-otp" className="block text-xs font-semibold text-[#374151] mb-1">
                    6-Digit OTP Code
                  </label>
                  <input
                    id="auth-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full px-4 py-3 text-center text-lg tracking-[0.35em] font-mono font-bold border border-[#D1D5DB] rounded-xl focus:outline-none focus:border-[#0C831F]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isBusy || otpCode.length !== 6}
                  className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] disabled:opacity-50 cursor-pointer"
                >
                  {isBusy ? 'Verifying...' : 'Verify OTP & Login'}
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setOtpStep('form');
                    setOtpCode('');
                    setErrorInfo(null);
                  }}
                  className="w-full py-2 text-xs font-semibold text-[#4B5563] hover:text-[#11181C] inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Edit mobile number or resend OTP</span>
                </button>
              </form>
            )
          ) : googleStep === 'signin' ? (
            <div className="py-4 text-center space-y-4">
              <p className="text-sm text-[#4B5563] leading-relaxed">
                Sign in with your Google account, then confirm your mobile number and address so the shopkeeper can prepare or deliver your order.
              </p>
              <GoogleSignInButton
                onClick={() => void handleGoogleLogin()}
                disabled={isBusy}
                label={isBusy ? 'Signing in...' : 'Continue with Google'}
                className="w-full"
              />
            </div>
          ) : (
            <form onSubmit={handleSaveGoogleCustomerProfile} className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-[#F0F9F1] border border-[#BBF7D0] flex items-start gap-2.5">
                <MapPin className="w-5 h-5 text-[#0C831F] shrink-0 mt-0.5" />
                <div className="text-xs text-[#11181C]">
                  <p className="font-semibold">Confirm Your Contact & Address</p>
                  <p className="mt-0.5 text-[#4B5563]">
                    Saved once so future grocery orders auto-fill and prevent fake bookings.
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="g-name" className="block text-xs font-semibold text-[#374151] mb-1">
                  Your Name
                </label>
                <input
                  id="g-name"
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
                <label htmlFor="g-phone" className="block text-xs font-semibold text-[#374151] mb-1">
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
                    id="g-phone"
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
                <label htmlFor="g-shop" className="block text-xs font-semibold text-[#374151] mb-1">
                  Shop / Building Name (optional)
                </label>
                <input
                  id="g-shop"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.SHOP_LANDMARK_MAX}
                  value={shopOrLandmark}
                  onChange={(e) => setShopOrLandmark(e.target.value)}
                  placeholder="e.g., Sri Sai Apartments or Near Main Temple"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#0C831F]"
                />
              </div>

              <div>
                <label htmlFor="g-address" className="block text-xs font-semibold text-[#374151] mb-1">
                  Delivery / Street Address
                </label>
                <textarea
                  id="g-address"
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
                {isBusy ? 'Saving...' : 'Save Address & Continue'}
              </button>
            </form>
          )}

        </div>
      </div>
    </div>
  );
};
