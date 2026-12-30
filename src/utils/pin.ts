function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPin(pin: string, existingSalt?: string): Promise<{ hash: string; salt: string }> {
  const saltBytes = existingSalt
    ? null
    : crypto.getRandomValues(new Uint8Array(16));
  const salt = existingSalt ?? toHex(saltBytes!);
  const payload = new TextEncoder().encode(`ivy-libre-pin-v1:${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', payload);
  return {
    hash: toHex(new Uint8Array(digest)),
    salt,
  };
}

export async function verifyPin(pin: string, storedHash: string, storedSalt: string): Promise<boolean> {
  if (!storedHash || !storedSalt) return false;
  const { hash } = await hashPin(pin, storedSalt);
  return hash === storedHash;
}

export async function readReceiptFile(file: File): Promise<{
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}> {
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('File too large (max 4 MB per receipt)');
  }

  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

  // Compress large raster images cleanly in browser so IndexedDB and E2EE vaults stay fast
  if (file.type.startsWith('image/') && file.type !== 'image/svg+xml' && typeof Image !== 'undefined') {
    try {
      const compressed = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1280;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.onerror = () => reject(new Error('Invalid image'));
        img.src = rawUrl;
      });
      return {
        name: file.name,
        mimeType: 'image/jpeg',
        size: compressed.length,
        dataUrl: compressed,
      };
    } catch {
      // Fallback to raw data URL
    }
  }

  return {
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    dataUrl: rawUrl,
  };
}
