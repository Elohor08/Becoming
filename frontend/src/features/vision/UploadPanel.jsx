import { useEffect, useRef, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import Landscape from "../../components/brand/Landscape";
import { Dialog, Button, Chip, SegmentedControl, useToast } from "../../components/ui";
import { categoryLabel } from "../../lib/categories";
import { LIBRARY, libraryUrl } from "./library";
import { BoardImage } from "./BoardCanvas";
import { deleteImage, listImages, uploadImage } from "./visionService";

/**
 * design/screens/05-vision-boards/VisionAI.html (Upload and Library tabs) and
 * VisionUploadM.html. "Generate with AI" comes with Becoming AI.
 * The library is our own illustrations (Step 66): the four landscapes and
 * pictures for common dreams, drawn for Becoming. Nothing comes from an
 * outside photo service, so nothing about you is sent anywhere.
 */
const PICTURE_GROUPS = ["all", ...new Set(LIBRARY.map((p) => p.category))];
const SCENES = [
  { key: "sunrise", label: "Sunrise" },
  { key: "day", label: "Day" },
  { key: "dusk", label: "Dusk" },
  { key: "night", label: "Night" },
];

export default function UploadPanel({ onAddImage, onAddScene, onAddLibrary, onDeleted, initialTab = "upload" }) {
  const toast = useToast();
  const input = useRef(null);
  const [tab, setTab] = useState(initialTab);
  const [images, setImages] = useState(null);
  const [busy, setBusy] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [group, setGroup] = useState("all");
  const pictures = group === "all" ? LIBRARY : LIBRARY.filter((p) => p.category === group);

  useEffect(() => {
    listImages()
      .then(setImages)
      .catch(() => setImages([]));
  }, []);

  async function send(files) {
    const list = [...files];
    if (!list.length) return;
    setBusy((n) => n + list.length);
    for (const file of list) {
      try {
        const image = await uploadImage(file);
        setImages((current) => [{ ...image, used: true }, ...(current ?? [])]);
        onAddImage(image.id);
      } catch (err) {
        toast.show(err.message, { tone: "error" });
      } finally {
        setBusy((n) => n - 1);
      }
    }
  }

  async function remove() {
    try {
      await deleteImage(removing.id);
      setImages((current) => current.filter((i) => i.id !== removing.id));
      onDeleted?.(removing.id);
      toast.show("Picture deleted.");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label="Add pictures from"
        value={tab}
        onChange={setTab}
        options={[
          { value: "upload", label: "Upload" },
          { value: "library", label: "Library" },
        ]}
      />

      {tab === "upload" ? (
        <>
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => (e.preventDefault(), setDragging(true))}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              send(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center gap-1.5 rounded-row border border-dashed px-4 py-6 text-center ${dragging ? "border-navy bg-hover" : "border-field bg-white"}`}
          >
            <Upload size={18} strokeWidth={1.7} className="text-navy" aria-hidden="true" />
            <span className="text-sm text-navy">
              <strong className="font-semibold">{busy ? `Uploading ${busy}…` : "Drop images here"}</strong>
              {!busy && " or browse"}
            </span>
            <span className="text-xs text-ink-3">JPG, PNG or HEIC · up to 10 MB each</span>
          </button>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/heic,image/heif,image/webp,.heic,.heif"
            multiple
            className="hidden"
            onChange={(e) => {
              send(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="flex flex-col gap-2">
            <span className="text-meta font-medium text-navy">Your uploads</span>
            {images === null && <span className="text-xs text-ink-3">Loading…</span>}
            {images?.length === 0 && <span className="text-xs text-ink-3">Pictures you upload show up here, ready to reuse.</span>}
            <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
              {images?.map((image) => (
                <li key={image.id} className="relative">
                  <button type="button" onClick={() => onAddImage(image.id)} className="block w-full overflow-hidden rounded-row" aria-label="Add this picture to the board">
                    <BoardImage imageId={image.id} size="thumb" className="h-[86px] w-full" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete picture"
                    onClick={() => setRemoving(image)}
                    className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-ink-2 hover:text-danger"
                  >
                    <Trash2 size={13} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                  <span className="mt-1 block text-[11px] text-ink-3">{image.used ? "On a board" : "Not used"}</span>
                </li>
              ))}
            </ul>
            <p className="m-0 text-xs text-ink-3">Uploads stay private, like your board.</p>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          {onAddLibrary && (
            <>
              <span className="text-meta font-medium text-navy">Pictures for your dreams</span>
              <div className="-mx-0.5 flex flex-wrap gap-1.5">
                {PICTURE_GROUPS.map((key) => (
                  <Chip key={key} selected={group === key} onClick={() => setGroup(key)}>
                    {key === "all" ? "All" : categoryLabel(key).split(" ")[0]}
                  </Chip>
                ))}
              </div>
              <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
                {pictures.map((picture) => (
                  <li key={picture.key}>
                    <button type="button" onClick={() => onAddLibrary(picture.key)} className="block w-full overflow-hidden rounded-row text-left" aria-label={`Add the picture "${picture.label}"`}>
                      <img src={libraryUrl(picture.key)} alt="" loading="lazy" className="block h-[86px] w-full object-cover" />
                    </button>
                    <span className="mt-1 block text-[11px] text-ink-3">{picture.label}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <span className="mt-2 text-meta font-medium text-navy">Becoming landscapes</span>
          <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
            {SCENES.map((scene) => (
              <li key={scene.key}>
                <button type="button" onClick={() => onAddScene(scene.key)} className="block w-full overflow-hidden rounded-row" aria-label={`Add the ${scene.label} landscape`}>
                  <Landscape variant={scene.key} className="h-[86px]" />
                </button>
              </li>
            ))}
          </ul>
          <p className="m-0 text-xs text-ink-3">All drawn for Becoming. Free to use on any board.</p>
        </div>
      )}

      <Dialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        size="sm"
        title="Delete this picture?"
        description="It will be removed from every board it's on."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={remove}>
              Delete
            </Button>
          </div>
        }
      />
    </div>
  );
}
