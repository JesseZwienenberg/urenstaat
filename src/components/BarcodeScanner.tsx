/** Full-screen camera view that reads one barcode. The code can also be typed. */
import { useEffect, useRef, useState } from 'react';
import { cleanBarcode } from '../lib/barcode';
import { cameraErrorText, createDetector, openCamera } from '../lib/scanner';
import { Button } from './ui';

const SCAN_EVERY_MS = 150;

export function BarcodeScanner({ onScan, onClose }: { onScan(code: string): void; onClose(): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState('');
  const [typed, setTyped] = useState('');
  // The latest callback, so the camera does not restart when the screen behind it re-renders.
  const report = useRef(onScan);
  report.current = onScan;

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function start() {
      try {
        // Both at once: the reader may need a moment to load while he is asked for the camera.
        const [camera, detector] = await Promise.all([openCamera(), createDetector()]);
        stream = camera;
        const element = video.current;
        if (stopped || !element) return;
        element.srcObject = camera;
        await element.play();

        const look = async () => {
          if (stopped) return;
          try {
            // readyState 2: the camera has delivered a picture.
            const found = element.readyState >= 2 ? await detector.detect(element) : [];
            const code = cleanBarcode(found[0]?.rawValue ?? '');
            if (code !== '' && !stopped) {
              stopped = true;
              navigator.vibrate?.(60);
              report.current(code);
              return;
            }
          } catch {
            // A single picture that cannot be read; the next one usually can.
          }
          timer = setTimeout(look, SCAN_EVERY_MS);
        };
        void look();
      } catch (err) {
        if (!stopped) setProblem(cameraErrorText(err));
      }
    }
    void start();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const typedCode = cleanBarcode(typed);

  return (
    <div role="dialog" aria-modal="true" aria-label="Scan barcode" className="fixed inset-0 z-50 flex flex-col bg-gray-900 text-white">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <video ref={video} playsInline muted className="h-full w-full object-cover" />
        {problem ? (
          <p role="alert" className="absolute inset-0 flex items-center bg-gray-900 p-6 text-lg">
            {problem}
          </p>
        ) : (
          <>
            {/* The aiming frame: a wide box with a line through the middle. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-36 w-[85%] max-w-md rounded-xl border-4 border-yellow-400 shadow-[0_0_0_100vmax_rgb(0_0_0/0.45)]">
                <div className="absolute inset-x-2 top-1/2 h-0.5 -translate-y-1/2 bg-red-500" />
              </div>
            </div>
            <p className="absolute inset-x-0 top-0 bg-gray-900/70 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 text-center text-lg font-semibold">
              Houd de barcode in het kader
            </p>
          </>
        )}
      </div>
      <form
        className="space-y-3 bg-gray-800 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        onSubmit={(e) => {
          e.preventDefault();
          if (typedCode !== '') onScan(typedCode);
        }}
      >
        <label className="block">
          <span className="mb-1 block text-base font-semibold">Lukt scannen niet? Typ de code</span>
          <span className="flex gap-2">
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              enterKeyHint="done"
              className="min-h-14 min-w-0 flex-1 rounded-xl border-2 border-gray-500 bg-white px-3 text-lg text-gray-900 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={typedCode === ''}
              className="min-h-14 rounded-xl bg-emerald-600 px-5 text-lg font-semibold disabled:bg-gray-600 disabled:text-gray-400"
            >
              OK
            </button>
          </span>
        </label>
        <Button variant="secondary" onClick={onClose}>
          Annuleer
        </Button>
      </form>
    </div>
  );
}
