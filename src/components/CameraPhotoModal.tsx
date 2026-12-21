import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  compressImageFile,
  compressImageSource,
  formatPhotoSizeKb,
  type CompressedPhoto,
} from '../utils/imageCapture';

interface CameraPhotoModalProps {
  isOpen: boolean;
  productName: string;
  currentSrc: string;
  hasCustomPhoto: boolean;
  onClose: () => void;
  onSave: (photo: CompressedPhoto) => Promise<void>;
  onReset?: () => Promise<void>;
}

export const CameraPhotoModal: React.FC<CameraPhotoModalProps> = ({
  isOpen,
  productName,
  currentSrc,
  hasCustomPhoto,
  onClose,
  onSave,
  onReset,
}) => {
  const [captured, setCaptured] = useState<CompressedPhoto | null>(null);
  const [isStreamActive, setIsStreamActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const phoneCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsStreamActive(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      setCaptured(null);
      setErrorMsg(null);
      setIsProcessing(false);
      setIsSaving(false);
      setFacingMode('environment');
    }
    return () => {
      stopStream();
    };
  }, [isOpen, stopStream]);

  const startLiveCamera = async (nextFacing: 'environment' | 'user' = facingMode) => {
    setErrorMsg(null);
    stopStream();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setErrorMsg(
        'Live viewfinder is unavailable in this browser. Tap "Open Phone Camera" above to capture directly.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: nextFacing },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setIsStreamActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          void videoRef.current.play().catch(() => {
            // Safari autoplay fallback handled by playsInline + muted
          });
        }
      });
    } catch {
      setErrorMsg(
        'Camera permission was blocked or unavailable in this frame. Tap "Open Phone Camera" to use your phone’s native camera app directly.'
      );
    }
  };

  const handleFlipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    void startLiveCamera(next);
  };

  const handleSnapFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setErrorMsg('Camera is still starting. Please wait a second and tap again.');
      return;
    }
    setErrorMsg(null);
    setIsProcessing(true);
    try {
      const photo = compressImageSource(video, video.videoWidth, video.videoHeight);
      stopStream();
      setCaptured(photo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not capture frame.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    stopStream();
    setIsProcessing(true);
    try {
      const photo = await compressImageFile(file);
      setCaptured(photo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not process selected photo.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSave = async () => {
    if (!captured) return;
    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onSave(captured);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save item photo.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    if (!onReset) return;
    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onReset();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reset photo.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
    >
      <div className="w-full max-w-md max-h-[92vh] flex flex-col bg-white border border-[#E4E9DF] rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E4E9DF] flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h3 id="camera-modal-title" className="text-base font-bold text-[#11181C] truncate">
              Update Item Photo
            </h3>
            <p className="text-xs text-[#64748B] truncate">{productName}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            aria-label="Close camera modal"
            className="p-2 rounded-lg text-[#4B5563] hover:bg-[#F3F4F1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden Native Camera & Gallery Inputs */}
        <input
          ref={phoneCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
        />

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {errorMsg ? (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          {/* 4:3 Preview / Live Viewfinder */}
          <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-[#F3F5F0] border border-[#E4E9DF]">
            {isStreamActive ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={handleFlipCamera}
                  title="Switch front/back camera"
                  aria-label="Switch camera"
                  className="absolute top-3 right-3 p-2 rounded-full bg-black/55 text-white hover:bg-black/75 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </>
            ) : captured ? (
              <img
                src={captured.dataUrl}
                alt={`Captured preview for ${productName}`}
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={currentSrc}
                alt={productName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            )}

            {isProcessing ? (
              <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-white text-xs font-semibold">
                Optimizing photo...
              </div>
            ) : null}
          </div>

          {captured ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-[#EAF8EC] border border-[#BBF7D0] text-[#14532D]">
                <span className="font-semibold">Ready to publish live</span>
                <span className="font-mono tabular-nums">
                  {formatPhotoSizeKb(captured.sizeBytes)} · {captured.width}×{captured.height}
                </span>
              </div>

              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className="w-full py-3 px-4 text-sm font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isSaving ? 'Saving Photo Live...' : 'Save Photo Live'}</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    setCaptured(null);
                    setErrorMsg(null);
                  }}
                  className="py-2.5 px-3 text-xs font-semibold text-[#374151] bg-[#FAFAF8] border border-[#D1D5DB] rounded-xl hover:bg-[#F3F4F1] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retake</span>
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={onClose}
                  className="py-2.5 px-3 text-xs font-semibold text-[#4B5563] border border-[#E4E9DF] rounded-xl hover:bg-[#F3F4F1] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : isStreamActive ? (
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleSnapFrame}
                className="w-full py-3 px-4 text-sm font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>Capture Photo</span>
              </button>
              <button
                type="button"
                onClick={stopStream}
                className="w-full py-2.5 px-3 text-xs font-semibold text-[#4B5563] border border-[#D1D5DB] rounded-xl hover:bg-[#F3F4F1] cursor-pointer"
              >
                Cancel Viewfinder
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => phoneCameraInputRef.current?.click()}
                className="w-full py-3 px-4 text-sm font-bold text-white bg-[#0C831F] rounded-xl hover:bg-[#096B19] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>Open Phone Camera</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void startLiveCamera('environment')}
                  className="py-2.5 px-3 text-xs font-semibold text-[#11181C] bg-[#F8FAFC] border border-[#D1D5DB] rounded-xl hover:bg-[#F1F5F9] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Live Camera</span>
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => galleryInputRef.current?.click()}
                  className="py-2.5 px-3 text-xs font-semibold text-[#11181C] bg-[#F8FAFC] border border-[#D1D5DB] rounded-xl hover:bg-[#F1F5F9] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Gallery Photo</span>
                </button>
              </div>

              {hasCustomPhoto && onReset ? (
                <button
                  type="button"
                  disabled={isSaving || isProcessing}
                  onClick={() => void handleReset()}
                  className="w-full py-2.5 px-3 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl hover:bg-[#FEE2E2] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Resetting...' : 'Reset to Default Studio Photo'}</span>
                </button>
              ) : null}

              <p className="text-[11px] text-center text-[#64748B] leading-relaxed">
                Photos are auto-cropped to 4:3 and optimized for fast customer loading.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
