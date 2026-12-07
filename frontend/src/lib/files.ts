/** Convert an uploaded image to a data URL, enforcing type and size limits. */
export function fileToDataUrl(file: File, maxBytes = 250_000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose an image file (PNG, JPEG, WebP or GIF).'));
      return;
    }
    if (file.size > maxBytes) {
      reject(new Error(`Image must be smaller than ${Math.round(maxBytes / 1024)} KB.`));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string') resolve(result);
      else reject(new Error('Could not read that file.'));
    };
    reader.readAsDataURL(file);
  });
}

export function clerkErrorMessage(error: unknown): string {
  const candidate = error as {
    errors?: Array<{ longMessage?: string; message?: string }>;
    message?: string;
  };
  return (
    candidate?.errors?.[0]?.longMessage ??
    candidate?.errors?.[0]?.message ??
    candidate?.message ??
    'Something went wrong. Please try again.'
  );
}
