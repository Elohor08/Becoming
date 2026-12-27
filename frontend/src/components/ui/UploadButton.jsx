import { useRef, useState } from "react";
import { PICTURE_TYPES, rememberFile, uploadFile } from "../../services/files";
import { useToast } from "./Toast";

// Pictures every browser can show straight away (HEIC waits for the server's copy).
const SHOWABLE = /^image\/(jpeg|png|webp)$/;

/**
 * A button that opens the file picker, uploads the chosen picture for
 * `purpose` and hands back the stored upload. Shows "Uploading…" meanwhile.
 */
export default function UploadButton({ purpose, onUploaded, children, className = "", label }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function chosen(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const upload = await uploadFile(file, purpose);
      if (SHOWABLE.test(file.type)) rememberFile(upload.id, file);
      onUploaded(upload);
    } catch (error) {
      toast.show(error.message || "We couldn't upload that picture. Try again.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" aria-label={label} onClick={() => input.current?.click()} disabled={busy} aria-busy={busy || undefined} className={className}>
        {busy ? "Uploading…" : children}
      </button>
      <input ref={input} type="file" accept={PICTURE_TYPES} className="hidden" tabIndex={-1} aria-hidden="true" onChange={chosen} />
    </>
  );
}
