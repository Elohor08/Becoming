import { useEffect, useRef, useState } from "react";
import { Image as ImageIcon, Search } from "lucide-react";
import { Button, Dialog, useToast } from "../../components/ui";
import { apiRequest } from "../../services/api";
import { rememberFile, uploadFile } from "../../services/files";

/**
 * Update profile photo (ChangePhoto.html / ChangePhotoM.html): drag the photo
 * to position it and zoom so your face fills the circle. The browser crops it
 * to a 512 × 512 square before uploading, so only what you chose is stored.
 */
const STAGE = 320;
const CIRCLE = 256;
const OUTPUT = 512;
const PREVIEWS = [64, 40, 24];

function clamp(offset, size) {
  const room = Math.max(0, (size - CIRCLE) / 2);
  return Math.min(room, Math.max(-room, offset));
}

export default function ChangePhotoDialog({ file, onClose, onSaved, onChooseAnother }) {
  const toast = useToast();
  const [url, setUrl] = useState(null);
  const [natural, setNatural] = useState(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const image = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    if (!file) return undefined;
    const next = URL.createObjectURL(file);
    setUrl(next);
    setNatural(null);
    setFailed(false);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    return () => URL.revokeObjectURL(next);
  }, [file]);

  const base = natural ? CIRCLE / Math.min(natural.w, natural.h) : 1;
  const width = natural ? natural.w * base * zoom : CIRCLE;
  const height = natural ? natural.h * base * zoom : CIRCLE;
  const x = clamp(offset.x, width);
  const y = clamp(offset.y, height);
  // The picture's top-left corner, measured from the circle's top-left corner.
  const left = CIRCLE / 2 + x - width / 2;
  const top = CIRCLE / 2 + y - height / 2;

  const placed = (scale) => ({ left: left * scale, top: top * scale, width: width * scale, height: height * scale });

  function down(event) {
    if (!natural) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { startX: event.clientX, startY: event.clientY, from: { x, y } };
  }

  function move(event) {
    if (!drag.current) return;
    const { startX, startY, from } = drag.current;
    setOffset({ x: clamp(from.x + event.clientX - startX, width), y: clamp(from.y + event.clientY - startY, height) });
  }

  function keys(event) {
    const step = event.shiftKey ? 20 : 6;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!moves[event.key]) return;
    event.preventDefault();
    const [dx, dy] = moves[event.key];
    setOffset({ x: clamp(x + dx, width), y: clamp(y + dy, height) });
  }

  async function cropped() {
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const box = placed(OUTPUT / CIRCLE);
    const context = canvas.getContext("2d");
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, OUTPUT, OUTPUT);
    context.drawImage(image.current, box.left, box.top, box.width, box.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) throw new Error("We couldn't prepare that photo. Try another one.");
    return blob;
  }

  async function save() {
    setSaving(true);
    try {
      // A photo this browser can't open (some HEIC files) is sent as it is;
      // the server makes it viewable and it shows centred.
      const blob = failed ? file : await cropped();
      const upload = await uploadFile(failed ? file : new File([blob], "photo.jpg", { type: "image/jpeg" }), "photo", "photo.jpg");
      const result = await apiRequest("/api/profile/me/photo", { method: "PUT", body: JSON.stringify({ upload_id: upload.id }) });
      if (!failed) {
        rememberFile(upload.id, blob, "thumb");
        rememberFile(upload.id, blob, "full");
      }
      onSaved(result.photo_id);
      toast.show("Profile photo updated.");
    } catch (error) {
      toast.show(error.message || "We couldn't save your photo. Try again.", { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={Boolean(file)}
      onClose={onClose}
      size="md"
      title="Update profile photo"
      footer={
        <div className="flex w-full justify-between gap-2">
          <Button variant="secondary" size="form" onClick={onChooseAnother} disabled={saving}>
            <ImageIcon size={15} strokeWidth={1.8} aria-hidden="true" />
            Choose another
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" size="form" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button size="form" onClick={save} disabled={saving || (!natural && !failed)}>
              {saving ? "Saving…" : "Save photo"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3.5">
        <p className="m-0 text-meta text-ink-2">
          {failed
            ? "This browser can't show this photo type, so you can't position it here. Save it as it is, or choose a JPG or PNG."
            : "Drag the photo to position it, and zoom to fit your face in the circle."}
        </p>
        <div
          role="group"
          tabIndex={natural ? 0 : -1}
          aria-label="Photo position. Drag, or use the arrow keys, to move it."
          className="relative mx-auto h-[320px] w-[320px] max-w-full cursor-grab touch-none select-none overflow-hidden rounded-dialog bg-[#1F1E1C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral active:cursor-grabbing"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onKeyDown={keys}
        >
          {url && !failed && (
            <img
              ref={image}
              src={url}
              alt=""
              draggable={false}
              onLoad={(event) => setNatural({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
              onError={() => setFailed(true)}
              className="pointer-events-none absolute max-w-none"
              style={{ ...placed(1), left: left + (STAGE - CIRCLE) / 2, top: top + (STAGE - CIRCLE) / 2 }}
            />
          )}
          {failed && <span className="absolute inset-0 flex items-center justify-center text-meta text-[#D8D7D3]">{file?.name}</span>}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ background: "radial-gradient(circle at center, transparent 128px, rgba(25,25,25,.45) 129px)" }}
          />
          <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white" />
        </div>
        <label className="flex items-center gap-3 text-meta text-ink-2">
          <Search size={16} strokeWidth={1.7} aria-hidden="true" />
          <span className="sr-only">Zoom</span>
          <input
            type="range"
            min="100"
            max="300"
            value={Math.round(zoom * 100)}
            onChange={(event) => setZoom(Number(event.target.value) / 100)}
            disabled={!natural}
            className="flex-1 accent-navy"
          />
          <span className="w-11 text-right tabular-nums">{Math.round(zoom * 100)}%</span>
        </label>
        <div className="flex flex-wrap items-center gap-4 border-t border-divider pt-3">
          <span className="text-xs text-ink-3">Preview</span>
          {PREVIEWS.map((size) => (
            <span key={size} aria-hidden="true" className="relative flex-none overflow-hidden rounded-full bg-[#3A3936]" style={{ width: size, height: size }}>
              {url && natural && <img src={url} alt="" className="absolute max-w-none" style={placed(size / CIRCLE)} />}
            </span>
          ))}
          <span className="text-xs text-ink-3">Profile · posts · comments</span>
        </div>
      </div>
    </Dialog>
  );
}
