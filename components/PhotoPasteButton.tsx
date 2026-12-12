"use client";

import { useEffect, useRef, useState } from "react";
import { ClipboardPaste, X } from "lucide-react";
import { NoClipboardPhotoError, photoFromPaste, readClipboardPhoto } from "@/lib/photo-clipboard";
import styles from "./PostDesigner.module.css";

type Props = { disabled: boolean; label: string; onPhoto: (file: File) => Promise<void> };

export default function PhotoPasteButton({ disabled, label, onPhoto }: Props) {
  const [reading, setReading] = useState(false);
  const [manual, setManual] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const target = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (manual) { dialog.current?.showModal(); target.current?.focus(); }
    else dialog.current?.close();
  }, [manual]);
  const paste = async () => {
    setError("");
    if (!navigator.clipboard?.read) { setManual(true); return; }
    setReading(true);
    try { await onPhoto(await readClipboardPhoto(navigator.clipboard)); }
    catch (cause) {
      if (cause instanceof NoClipboardPhotoError) setError(cause.message);
      setManual(true);
    } finally { setReading(false); }
  };
  return <>
    <button type="button" className={styles.pasteButton} aria-label={label} disabled={disabled || reading} onClick={() => void paste()}><ClipboardPaste size={16} aria-hidden="true" />{reading ? "Alınıyor…" : "Yapıştır"}</button>
    {manual && <dialog ref={dialog} className={styles.pasteDialog} aria-labelledby="paste-photo-title" onCancel={event => { event.preventDefault(); setManual(false); }}>
      <div className={styles.pasteDialogHeading}><h2 id="paste-photo-title">Fotoğrafı yapıştır</h2><button type="button" aria-label="Yapıştırma penceresini kapat" onClick={() => setManual(false)}><X size={18} /></button></div>
      <p>Alana basılı tutup Yapıştır’ı seç veya Ctrl/Cmd + V kullan.</p>
      <textarea ref={target} className={styles.pasteTarget} aria-label="Fotoğraf yapıştırma alanı" placeholder="Fotoğrafı buraya yapıştır" value="" onChange={() => {}} disabled={reading} onPaste={event => {
        event.preventDefault(); event.stopPropagation();
        const file = photoFromPaste(event.clipboardData);
        if (!file) { setError("Panoda fotoğraf bulunamadı. Görseli fotoğraf olarak kopyala."); return; }
        setReading(true); setError("");
        void onPhoto(file).then(() => setManual(false)).catch(() => setError("Fotoğraf yapıştırılamadı. Tekrar dene.")).finally(() => setReading(false));
      }} />
      {error && <p className={styles.warning} role="alert">{error}</p>}
    </dialog>}
  </>;
}
