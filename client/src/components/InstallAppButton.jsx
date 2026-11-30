import { useEffect, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';

export default function InstallAppButton({ compact = false }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    if (standalone) {
      setIsInstalled(true);
      return;
    }

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setDeferredPrompt(null);
      }
      return;
    }
    setShowGuide((prev) => !prev);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 transition'
            : 'flex w-full items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>Install App</span>
      </button>

      {showGuide && (
        <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] text-slate-700 shadow-md">
          <div className="flex items-start gap-1.5">
            <Smartphone className="h-3.5 w-3.5 shrink-0 text-indigo-600 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900">Install on Phone or PC:</p>
              <p className="mt-0.5 text-slate-600">
                • <strong>Android Chrome:</strong> Top-right <code>⋮</code> → <strong>Install app</strong>
              </p>
              <p className="text-slate-600">
                • <strong>iPhone Safari:</strong> Share (<code>↑</code>) → <strong>Add to Home Screen</strong>
              </p>
              <p className="text-slate-600">
                • <strong>PC Chrome / Edge:</strong> Click the install icon on the right side of the address bar
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
