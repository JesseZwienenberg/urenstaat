/** Reading barcodes from the camera. */
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

export interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

interface NativeBarcodeDetector {
  new (options?: { formats?: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
}

/** The kinds of code found on materials and on home-made stickers. */
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code', 'data_matrix'];

/**
 * Chrome on Android reads barcodes itself. Other browsers (iPhone, desktop) get a reader
 * that is part of the app, loaded only when it is needed. It works offline too.
 */
export async function createDetector(): Promise<Detector> {
  const native = (globalThis as { BarcodeDetector?: NativeBarcodeDetector }).BarcodeDetector;
  if (native) {
    try {
      const supported = await native.getSupportedFormats();
      const formats = FORMATS.filter((f) => supported.includes(f));
      if (formats.includes('ean_13') && formats.includes('code_128')) return new native({ formats });
    } catch {
      // Fall through to the built-in reader.
    }
  }
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
  // The reader's own file, from this app instead of from a server elsewhere.
  prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } });
  return new BarcodeDetector({ formats: FORMATS as never });
}

/** The camera on the back of the phone, sharp enough for the thin bars of a small sticker. */
export function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(new DOMException('No camera', 'NotFoundError'));
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
}

/** A Dutch explanation of why the camera did not start. */
export function cameraErrorText(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'De app mag de camera niet gebruiken. Tik op het slotje naast het adres en zet Camera op Toestaan. Of typ de code hieronder.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'Geen camera gevonden. Typ de code hieronder.';
  if (name === 'NotReadableError') return 'De camera is in gebruik door een andere app. Sluit die en probeer opnieuw.';
  return 'De camera start niet. Typ de code hieronder.';
}
