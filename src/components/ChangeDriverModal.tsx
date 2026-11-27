import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ArrowLeft, Camera, Check, Image as ImageIcon, RotateCcw, ZoomIn, ZoomOut} from 'lucide-react';

declare global {
  interface Window {
    AndroidDriverBridge?: {
      isNativeAvailable?: () => boolean;
      takePhoto?: () => void;
      pickFromGallery?: () => void;
    };
    __onNativeDriverPhotoSelected?: (dataUrl: string) => void;
    __onNativeDriverPhotoError?: (message: string) => void;
  }
}

interface ChangeDriverModalProps {
  currentPhoto: string | null;
  onSaveDriver: (dataUrl: string | null) => void;
  onBack: () => void;
}

const PREVIEW_W = 192;
const PREVIEW_H = 240;

export const ChangeDriverModal: React.FC<ChangeDriverModalProps> = ({
  currentPhoto,
  onSaveDriver,
  onBack,
}) => {
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Strict 1:1 proportional oval face framing state (zero stretching / zero dark side borders)
  const [pendingSrc, setPendingSrc] = useState<string | null>(null);
  const [pendingImgSize, setPendingImgSize] = useState<{w: number; h: number} | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{x: number; y: number}>({x: 0, y: 0});
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({active: false, startX: 0, startY: 0, origX: 0, origY: 0});

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      stopWebcam();
    };
  }, [stopWebcam]);

  const loadPendingImage = useCallback((src: string) => {
    setStatusError(null);
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setPendingImgSize({w: img.naturalWidth, h: img.naturalHeight});
        setPendingSrc(src);
        setZoom(1.1);
        setPan({x: 0, y: 0});
      } else {
        setStatusError('Could not read the selected photo. Please try another image.');
      }
    };
    img.onerror = () => {
      setStatusError('Could not load the selected photo. Please try another image.');
    };
    img.src = src;
  }, []);

  useEffect(() => {
    window.__onNativeDriverPhotoSelected = (dataUrl: string) => {
      if (dataUrl && dataUrl.startsWith('data:image/')) {
        loadPendingImage(dataUrl);
      } else {
        setStatusError('Invalid photo returned from device.');
      }
    };
    window.__onNativeDriverPhotoError = (msg: string) => {
      if (msg && msg !== 'cancelled') {
        setStatusError(msg);
      }
    };
    return () => {
      delete window.__onNativeDriverPhotoSelected;
      delete window.__onNativeDriverPhotoError;
    };
  }, [loadPendingImage]);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraOpen]);

  const handleTakePhoto = async () => {
    setStatusError(null);
    const nativeBridge = window.AndroidDriverBridge;
    if (nativeBridge && nativeBridge.takePhoto) {
      nativeBridge.takePhoto();
      return;
    }

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {facingMode: 'user', width: {ideal: 720}, height: {ideal: 720}},
          audio: false,
        });
        streamRef.current = stream;
        setCameraOpen(true);
        return;
      } catch {
        // Fallback to native file camera capture input
      }
    }
    cameraFallbackInputRef.current?.click();
  };

  const handleChooseFromGallery = () => {
    setStatusError(null);
    const nativeBridge = window.AndroidDriverBridge;
    if (nativeBridge && nativeBridge.pickFromGallery) {
      nativeBridge.pickFromGallery();
      return;
    }
    galleryInputRef.current?.click();
  };

  const handleCaptureWebcam = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopWebcam();
    loadPendingImage(dataUrl);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        loadPendingImage(reader.result);
      }
    };
    reader.onerror = () => {
      setStatusError('Failed to read image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmCroppedDriver = () => {
    if (!pendingSrc || !pendingImgSize) return;
    const img = new Image();
    img.onload = () => {
      const outW = 320;
      const outH = 400;
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Exact 1:1 unstretched cover extraction aligned to the 4:5 oval window
      const baseScale = Math.max(PREVIEW_W / img.naturalWidth, PREVIEW_H / img.naturalHeight);
      const totalScale = baseScale * zoom;
      const cropW = PREVIEW_W / totalScale;
      const cropH = PREVIEW_H / totalScale;

      const maxOffsetX = Math.max(0, (img.naturalWidth - cropW) / 2);
      const maxOffsetY = Math.max(0, (img.naturalHeight - cropH) / 2);
      const dxSrc = Math.max(-maxOffsetX, Math.min(maxOffsetX, -pan.x / totalScale));
      const dySrc = Math.max(-maxOffsetY, Math.min(maxOffsetY, -pan.y / totalScale));

      const sx = (img.naturalWidth - cropW) / 2 + dxSrc;
      const sy = (img.naturalHeight - cropH) / 2 + dySrc;

      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, outW, outH);
      const finalDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      onSaveDriver(finalDataUrl);
      setPendingSrc(null);
      setPendingImgSize(null);
    };
    img.src = pendingSrc;
  };

  let imgDisplayW = PREVIEW_W;
  let imgDisplayH = PREVIEW_H;
  if (pendingImgSize) {
    const baseScale = Math.max(PREVIEW_W / pendingImgSize.w, PREVIEW_H / pendingImgSize.h);
    imgDisplayW = pendingImgSize.w * baseScale * zoom;
    imgDisplayH = pendingImgSize.h * baseScale * zoom;
  }

  return (
    <div className="absolute inset-0 bg-slate-950/92 flex flex-col p-4 sm:p-5 overflow-hidden">
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={cameraFallbackInputRef}
        type="file"
        accept="image/*"
        capture="user"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Header */}
      <div className="flex items-center justify-between gap-4 pb-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              stopWebcam();
              onBack();
            }}
            aria-label="Back to main menu"
            className="w-11 h-11 flex items-center justify-center rounded-xl bg-slate-800 border border-white/15 text-white hover:bg-slate-700"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white leading-tight">
              Change Driver
            </h2>
            <p className="text-xs text-slate-400">
              Clean oval face framing · Preserves exact facial features & proportions
            </p>
          </div>
        </div>

        {currentPhoto && !pendingSrc && !cameraOpen && (
          <button
            type="button"
            onClick={() => onSaveDriver(null)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 border border-white/15 text-slate-200 font-bold text-xs sm:text-sm hover:bg-slate-700"
          >
            <RotateCcw className="w-4 h-4" />
            Use Default Driver
          </button>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 flex items-center justify-center gap-6 py-3 overflow-y-auto">
        {cameraOpen ? (
          <div className="flex flex-col items-center gap-4 bg-slate-900/90 border border-white/15 rounded-2xl p-4 sm:p-5 max-w-md w-full">
            <div
              className="overflow-hidden bg-slate-900"
              style={{width: PREVIEW_W, height: PREVIEW_H, borderRadius: '9999px'}}
            >
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            </div>
            <div className="flex items-center gap-3 w-full">
              <button
                type="button"
                onClick={stopWebcam}
                className="flex-1 py-3 rounded-xl bg-slate-800 text-slate-200 font-bold text-sm hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCaptureWebcam}
                className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm hover:bg-emerald-400"
              >
                <Camera className="w-4 h-4" />
                Capture
              </button>
            </div>
          </div>
        ) : pendingSrc && pendingImgSize ? (
          <div className="flex flex-col sm:flex-row items-center gap-5 bg-slate-900/90 border border-white/15 rounded-2xl p-4 sm:p-5 max-w-xl w-full">
            {/* Clean Oval Unstretched Face Frame Adjuster (Zero black borders!) */}
            <div
              className="relative overflow-hidden bg-slate-900 shrink-0 touch-none cursor-grab active:cursor-grabbing select-none shadow-2xl"
              style={{width: PREVIEW_W, height: PREVIEW_H, borderRadius: '9999px'}}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                dragRef.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: pan.x,
                  origY: pan.y,
                };
              }}
              onPointerMove={(e) => {
                if (!dragRef.current.active) return;
                const maxX = Math.max(0, (imgDisplayW - PREVIEW_W) / 2);
                const maxY = Math.max(0, (imgDisplayH - PREVIEW_H) / 2);
                const nx = dragRef.current.origX + (e.clientX - dragRef.current.startX);
                const ny = dragRef.current.origY + (e.clientY - dragRef.current.startY);
                setPan({
                  x: Math.max(-maxX, Math.min(maxX, nx)),
                  y: Math.max(-maxY, Math.min(maxY, ny)),
                });
              }}
              onPointerUp={() => {
                dragRef.current.active = false;
              }}
              onPointerCancel={() => {
                dragRef.current.active = false;
              }}
            >
              <img
                src={pendingSrc}
                alt="Adjust oval driver face"
                draggable={false}
                style={{
                  width: `${imgDisplayW}px`,
                  height: `${imgDisplayH}px`,
                  maxWidth: 'none',
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
                }}
              />
            </div>

            <div className="flex-1 flex flex-col gap-3 w-full">
              <div>
                <h3 className="text-base font-black text-white">Center Face in Oval</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Drag & zoom so your face fills the oval cleanly with no dark side backgrounds.
                </p>
              </div>

              <div className="flex items-center gap-2 bg-slate-950/70 border border-white/10 rounded-xl px-3 py-2">
                <ZoomOut className="w-4 h-4 text-slate-400" />
                <input
                  type="range"
                  min={1}
                  max={2.6}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => {
                    const nextZoom = parseFloat(e.target.value);
                    setZoom(nextZoom);
                    if (pendingImgSize) {
                      const baseScale = Math.max(
                        PREVIEW_W / pendingImgSize.w,
                        PREVIEW_H / pendingImgSize.h
                      );
                      const maxX = Math.max(0, (pendingImgSize.w * baseScale * nextZoom - PREVIEW_W) / 2);
                      const maxY = Math.max(0, (pendingImgSize.h * baseScale * nextZoom - PREVIEW_H) / 2);
                      setPan((prev) => ({
                        x: Math.max(-maxX, Math.min(maxX, prev.x)),
                        y: Math.max(-maxY, Math.min(maxY, prev.y)),
                      }));
                    }
                  }}
                  aria-label="Zoom driver photo"
                  className="flex-1 accent-amber-400"
                />
                <ZoomIn className="w-4 h-4 text-slate-400" />
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPendingSrc(null);
                    setPendingImgSize(null);
                  }}
                  className="flex-1 py-3 rounded-xl bg-slate-800 text-slate-200 font-bold text-sm hover:bg-slate-700"
                >
                  Retake
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCroppedDriver}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm hover:bg-emerald-400"
                >
                  <Check className="w-4 h-4" />
                  Save Driver
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-6 bg-slate-900/85 border border-white/15 rounded-2xl p-5 max-w-xl w-full">
            {/* Clean Oval Active Driver Preview (Zero dark borders!) */}
            <div className="flex flex-col items-center shrink-0">
              <div
                className="w-36 h-44 overflow-hidden bg-slate-900 shadow-2xl"
                style={{borderRadius: '9999px'}}
              >
                <img
                  src={currentPhoto ?? './assets/driver_front.jpg'}
                  alt="Current driver"
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover ${
                    currentPhoto ? 'object-center' : 'object-center scale-[1.85]'
                  }`}
                />
              </div>
              <span className="mt-2.5 text-xs font-bold text-slate-300">
                {currentPhoto ? 'CUSTOM DRIVER ACTIVE' : 'DEFAULT DRIVER'}
              </span>
            </div>

            <div className="flex-1 flex flex-col gap-3 w-full">
              <button
                type="button"
                onClick={handleTakePhoto}
                className="w-full flex items-center justify-center gap-3 py-3.5 px-5 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 font-black text-base shadow-lg hover:brightness-105 active:scale-95 transition-transform"
              >
                <Camera className="w-5 h-5" />
                Take Photo
              </button>

              <button
                type="button"
                onClick={handleChooseFromGallery}
                className="w-full flex items-center justify-center gap-3 py-3.5 px-5 rounded-xl bg-sky-500 text-slate-950 font-black text-base shadow-lg hover:bg-sky-400 active:scale-95 transition-transform"
              >
                <ImageIcon className="w-5 h-5" />
                Choose from Gallery
              </button>

              {statusError && (
                <p className="text-xs font-semibold text-rose-400 bg-rose-950/50 border border-rose-500/30 rounded-lg px-3 py-2">
                  {statusError}
                </p>
              )}

              <p className="text-xs text-slate-400">
                Both default and custom photos render inside a clean oval portrait blended
                naturally into your driver&apos;s racing suit.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
