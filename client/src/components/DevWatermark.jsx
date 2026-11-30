import { useEffect, useRef, useState } from 'react';

export default function DevWatermark() {
  const [visible, setVisible] = useState(false);
  const bufferRef = useRef('');
  const lastTimeRef = useRef(0);

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return;
      }
      if (!e.key || e.key.length !== 1) return;

      const now = Date.now();
      if (now - lastTimeRef.current > 1500) {
        bufferRef.current = '';
      }
      lastTimeRef.current = now;

      bufferRef.current = (bufferRef.current + e.key.toLowerCase()).slice(-4);
      if (bufferRef.current === 'gpgp') {
        bufferRef.current = '';
        setVisible(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      setVisible(false);
    }, 3000);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2.5 rounded-xl border border-slate-700/80 bg-slate-900/95 px-3.5 py-2 text-xs text-slate-100 shadow-xl backdrop-blur-sm">
      <span className="h-2 w-2 rounded-full bg-sky-400" />
      <div className="leading-tight">
        <p className="font-semibold text-white">Developed by Gaurav Pandey</p>
        <p className="text-[10px] text-slate-400">pandeygaurav9801@gmail.com</p>
      </div>
      <button
        type="button"
        onClick={() => setVisible(false)}
        className="ml-1 rounded px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-slate-800 hover:text-white"
        aria-label="Hide"
      >
        ✕
      </button>
    </div>
  );
}
