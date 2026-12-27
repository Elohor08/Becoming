import { useRef } from "react";
import { FileText, Image as ImageIcon, Loader2, Paperclip, X } from "lucide-react";
import { useToast } from "../../components/ui";
import { EVIDENCE_TYPES, deleteFile, fileSize, openFile, uploadFile } from "../../services/files";

export const MAX_EVIDENCE = 5;

function FileIcon({ file, size = 16 }) {
  const Icon = file.kind === "document" ? FileText : ImageIcon;
  return <Icon size={size} strokeWidth={1.7} className="flex-none text-ink-3" aria-hidden="true" />;
}

/**
 * Evidence in the "Complete milestone" dialog (MilestoneDialog.html): files
 * upload as soon as they're picked; the milestone keeps them when saved.
 * `files` items: { id, name, bytes, kind, fresh } (fresh = uploaded in this
 * dialog, so removing it deletes it straight away).
 */
export function EvidenceField({ files, onChange, uploading, setUploading }) {
  const input = useRef(null);
  const toast = useToast();
  const room = MAX_EVIDENCE - files.length - uploading.length;

  async function chosen(event) {
    const picked = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!picked.length) return;
    if (picked.length > room) toast.show(`You can attach up to ${MAX_EVIDENCE} files.`, { tone: "error" });
    for (const file of picked.slice(0, Math.max(0, room))) {
      const key = `${file.name}-${file.size}-${Math.random()}`;
      setUploading((list) => [...list, { key, name: file.name }]);
      try {
        const upload = await uploadFile(file, "evidence");
        onChange((list) => [...list, { ...upload, fresh: true }]);
      } catch (error) {
        toast.show(error.message || `We couldn't upload "${file.name}".`, { tone: "error" });
      } finally {
        setUploading((list) => list.filter((item) => item.key !== key));
      }
    }
  }

  function remove(file) {
    onChange((list) => list.filter((item) => item.id !== file.id));
    if (file.fresh) deleteFile(file.id).catch(() => {});
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-navy" id="evidence-label">
        Evidence
      </span>
      <div className="flex flex-col gap-2" role="group" aria-labelledby="evidence-label">
        {files.map((file) => (
          <div key={file.id} className="flex items-center gap-2.5 rounded-dialog border border-edge px-3 py-2.5 shadow-[0_6px_22px_rgba(20,33,61,.05)]">
            <FileIcon file={file} />
            <span className="flex min-w-0 flex-1 flex-col">
              <button type="button" onClick={() => openFile(file.id).catch(() => toast.show("We couldn't open that file.", { tone: "error" }))} className="truncate text-left text-[13px] font-medium text-navy hover:underline">
                {file.name}
              </button>
              <span className="text-xs text-ink-3">
                {fileSize(file.bytes)} · {file.fresh ? "uploaded" : "attached"}
              </span>
            </span>
            <button
              type="button"
              aria-label={`Remove ${file.name}`}
              onClick={() => remove(file)}
              className="flex h-8 w-8 flex-none items-center justify-center rounded-field text-ink-3 hover:bg-hover hover:text-navy"
            >
              <X size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        ))}
        {uploading.map((item) => (
          <div key={item.key} className="flex items-center gap-2.5 rounded-dialog border border-edge px-3 py-2.5" role="status">
            <Loader2 size={16} strokeWidth={1.8} className="flex-none animate-spin text-ink-3" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-[13px] text-ink-2">Uploading {item.name}…</span>
          </div>
        ))}
        {room > 0 && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex h-14 items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-field bg-white text-[13px] text-ink-2 hover:bg-hover"
          >
            <Paperclip size={15} strokeWidth={1.7} aria-hidden="true" />
            Add image, document or certificate
          </button>
        )}
        <input ref={input} type="file" multiple accept={EVIDENCE_TYPES} className="hidden" tabIndex={-1} aria-hidden="true" onChange={chosen} />
      </div>
      <span className="text-xs text-ink-3">Pictures, PDFs and Word documents up to 10 MB. Up to {MAX_EVIDENCE} files.</span>
    </div>
  );
}

/** Small chips for evidence on a milestone; each opens the file in a new tab. */
export function EvidenceChips({ files = [], className = "" }) {
  const toast = useToast();
  if (!files.length) return null;
  return (
    <span className={`flex flex-wrap gap-1.5 ${className}`}>
      {files.map((file) => (
        <button
          key={file.id}
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            openFile(file.id).catch(() => toast.show("We couldn't open that file.", { tone: "error" }));
          }}
          className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-medium text-navy hover:bg-hover"
        >
          <FileIcon file={file} size={13} />
          <span className="truncate">{file.name}</span>
        </button>
      ))}
    </span>
  );
}
