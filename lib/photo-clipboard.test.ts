import { test } from "node:test";
import assert from "node:assert/strict";
import { readClipboardPhoto, photoFromPaste, NoClipboardPhotoError } from "./photo-clipboard";

test("clipboard PNG bytes and alpha-capable MIME are preserved", async () => {
  const png = new Blob([new Uint8Array([137, 80, 78, 71, 0, 1, 2, 3])], { type: "image/png" });
  const clipboard = { read: async () => [{ types: ["text/html", "image/png"], getType: async (type: string) => { assert.equal(type, "image/png"); return png; } }] } as unknown as Pick<Clipboard, "read">;
  const photo = await readClipboardPhoto(clipboard);
  assert.equal(photo.type, "image/png");
  assert.equal(photo.name, "yapistirilan-fotograf.png");
  assert.deepEqual(new Uint8Array(await photo.arrayBuffer()), new Uint8Array(await png.arrayBuffer()));
});

test("a copied link or HTML is not mistaken for an uploaded photo", async () => {
  const clipboard = { read: async () => [{ types: ["text/html", "text/plain"] }] } as unknown as Pick<Clipboard, "read">;
  await assert.rejects(readClipboardPhoto(clipboard), NoClipboardPhotoError);
});

test("native paste supports files and item-only mobile clipboard events", () => {
  const photo = new File(["png"], "photo.png", { type: "image/png" });
  assert.equal(photoFromPaste({ files: [photo], items: [] } as unknown as DataTransfer), photo);
  assert.equal(photoFromPaste({ files: [], items: [{ kind: "file", type: "image/png", getAsFile: () => photo }] } as unknown as DataTransfer), photo);
  assert.equal(photoFromPaste({ files: [], items: [{ kind: "string", type: "text/plain" }] } as unknown as DataTransfer), null);
});
