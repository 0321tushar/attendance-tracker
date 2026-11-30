import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, SwitchCamera, Trash2, Upload } from 'lucide-react';

/**
 * Reusable live camera capture component for Selfie / Office Site Photo proof.
 * Compresses captured frames to a lightweight JPEG Data URL (~30-60 KB).
 */
export default function CameraCapture({
  value,
  onChange,
  label = 'Live Selfie / Site Photo Proof',
  defaultFacing = 'user',
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState(defaultFacing);
  const [cameraError, setCameraError] = useState('');
  const [starting, setStarting] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopStream();
    };
  }, []);

  const startCamera = async (mode = facingMode) => {
    setCameraError('');
    setStarting(true);
    stopStream();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Live camera API unavailable in this browser. Use Upload / Phone Camera below.');
      setStarting(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch (err) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access or use Upload / Phone Camera.'
          : 'Could not open camera on this device. Use Upload / Phone Camera below.'
      );
      setCameraOpen(false);
    } finally {
      setStarting(false);
    }
  };

  const handleToggleFacing = () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    if (cameraOpen) {
      startCamera(next);
    }
  };

  const compressCanvasToJpeg = (sourceWidth, sourceHeight, drawFn) => {
    const maxW = 640;
    const scale = sourceWidth > maxW ? maxW / sourceWidth : 1;
    const w = Math.max(1, Math.round(sourceWidth * scale));
    const h = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    drawFn(ctx, w, h);
    return canvas.toDataURL('image/jpeg', 0.65);
  };

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const dataUrl = compressCanvasToJpeg(video.videoWidth, video.videoHeight, (ctx, w, h) => {
      ctx.drawImage(video, 0, 0, w, h);
    });
    stopStream();
    setCameraOpen(false);
    onChange(dataUrl);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const dataUrl = compressCanvasToJpeg(img.width, img.height, (ctx, w, h) => {
          ctx.drawImage(img, 0, 0, w, h);
        });
        stopStream();
        setCameraOpen(false);
        setCameraError('');
        onChange(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <Camera className="h-3.5 w-3.5 text-indigo-600" />
          <span>{label}</span>
        </div>
        {!value && !cameraOpen && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={starting}
              onClick={() => startCamera(facingMode)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-60"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>{starting ? 'Opening...' : 'Open Camera'}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3 w-3" />
              <span>Phone Camera / File</span>
            </button>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture={facingMode === 'user' ? 'user' : 'environment'}
        onChange={handleFileChange}
        className="hidden"
      />

      {cameraError && (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
          {cameraError}
        </p>
      )}

      {cameraOpen && !value && (
        <div className="mt-2.5 space-y-2">
          <div className="relative overflow-hidden rounded-lg border border-slate-300 bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-56 w-full object-cover"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleToggleFacing}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <SwitchCamera className="h-3.5 w-3.5" />
              <span>{facingMode === 'user' ? 'Switch to Back Cam' : 'Switch to Selfie Cam'}</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  setCameraOpen(false);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSnap}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow hover:bg-emerald-700"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>📸 Capture Photo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {value && (
        <div className="mt-2.5 flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2">
          <img
            src={value}
            alt="Captured proof"
            className="h-16 w-20 rounded-md border border-slate-200 object-cover"
          />
          <div className="flex-1 text-[11px]">
            <p className="font-semibold text-emerald-800">✓ Photo Proof Captured</p>
            <p className="text-slate-500">Will be saved with your GPS timestamp.</p>
            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  startCamera(facingMode);
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retake</span>
              </button>
              <button
                type="button"
                onClick={() => onChange(null)}
                className="inline-flex items-center gap-1 rounded border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3 w-3" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
