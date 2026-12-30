/** Lecture d'un QR code depuis une image (photo, capture d'écran, image collée) : sans caméra en direct. */

type Detector = { detect: (src: CanvasImageSource) => Promise<Array<{ rawValue: string }>> };

async function loadBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file);
    } catch {
      /* repli sur <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function decodeQrFromImage(file: Blob): Promise<string | undefined> {
  const bitmap = await loadBitmap(file);
  const w = "naturalWidth" in bitmap ? bitmap.naturalWidth : bitmap.width;
  const h = "naturalHeight" in bitmap ? bitmap.naturalHeight : bitmap.height;
  if (!w || !h) return undefined;

  const Ctor = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
  if (Ctor) {
    try {
      const found = (await new Ctor({ formats: ["qr_code"] }).detect(bitmap))[0]?.rawValue;
      if (found) return found;
    } catch {
      /* repli jsQR */
    }
  }

  const jsQR = (await import("jsqr")).default;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return undefined;
  // Plusieurs échelles : un QR minuscule dans une grande photo, ou une photo trop détaillée, se lit mieux réduit/agrandi.
  for (const maxSide of [1600, 1000, 640, 2400]) {
    const scale = Math.min(1, maxSide / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const value = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })?.data;
    if (value) return value;
  }
  return undefined;
}
