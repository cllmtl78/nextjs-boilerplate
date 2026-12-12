const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

export class NoClipboardPhotoError extends Error {
  constructor() { super("Panoda fotoğraf bulunamadı. Görseli kopyalayıp tekrar dene."); }
}

export async function readClipboardPhoto(clipboard: Pick<Clipboard, "read">): Promise<File> {
  const items = await clipboard.read();
  for (const item of items) {
    const type = IMAGE_TYPES.find(type => item.types.includes(type));
    if (!type) continue;
    const blob = await item.getType(type);
    const extension = type === "image/jpeg" ? "jpg" : type.slice(6);
    return new File([blob], `yapistirilan-fotograf.${extension}`, { type });
  }
  throw new NoClipboardPhotoError();
}

export function photoFromPaste(data: DataTransfer): File | null {
  for (const file of Array.from(data.files)) if (IMAGE_TYPES.includes(file.type)) return file;
  for (const item of Array.from(data.items)) {
    if (item.kind === "file" && IMAGE_TYPES.includes(item.type)) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}
