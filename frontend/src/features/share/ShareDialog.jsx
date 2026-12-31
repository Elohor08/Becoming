import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toBlob } from "html-to-image";
import { Download, Flag, Globe, Image as ImageIcon, Link2, MessageCircle, MoreHorizontal, Type, Users, X } from "lucide-react";
import useIsDesktop from "../../lib/useIsDesktop";
import { Button, Skeleton, Switch, Textarea, useToast } from "../../components/ui";
import ShareCard, { FORMATS, cardFrom } from "./ShareCard";
import { getShare, saveShare, shareUrl, stopSharing, uploadShareImage } from "./shareService";

/**
 * "You reached stop 5. Want to share it?" (design/screens/04 MilestoneShare
 * and MilestoneShareM). The picture is drawn here, in the browser; the link
 * page and link previews use the square one.
 */
const TABS = [
  { id: "square", label: "Square post" },
  { id: "story", label: "Story" },
  { id: "link", label: "Link only" },
];

const TARGETS = [
  { id: "whatsapp", label: "WhatsApp", hint: "Status or chat", icon: MessageCircle },
  { id: "instagram", label: "Instagram", hint: "Story or post", icon: ImageIcon },
  { id: "linkedin", label: "LinkedIn", hint: "Post", icon: Users },
  { id: "x", label: "X", hint: "Post", icon: Type },
  { id: "facebook", label: "Facebook", hint: "Post", icon: Globe },
  { id: "copy", label: "Copy link", hint: "", icon: Link2 },
];

const SETTINGS = ["show_name", "show_journey", "show_profile", "show_evidence", "caption"];
const pick = (s) => Object.fromEntries(SETTINGS.map((k) => [k, s[k]]));
const same = (a, b) => SETTINGS.every((k) => a[k] === b[k]);

async function draw(node, format) {
  const f = FORMATS[format];
  await document.fonts?.ready;
  return toBlob(node, { width: f.width, height: f.height, pixelRatio: f.ratio, style: { transform: "none", margin: "0", borderRadius: "0", boxShadow: "none" } });
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function Preview({ card, tab, squareRef, storyRef, facts }) {
  const box = useRef(null);
  const [width, setWidth] = useState(440);
  useEffect(() => {
    const node = box.current;
    if (!node) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const squareScale = Math.min(1, width / FORMATS.square.width);
  const storyScale = Math.min(1, (width * 0.62) / FORMATS.story.width);
  return (
    <div ref={box} className="flex w-full flex-col items-center">
      {/* Both cards stay drawn (the square one feeds the link preview); only one shows. */}
      <div className={tab === "story" ? "pointer-events-none fixed -left-[9999px] top-0" : ""} style={{ width: FORMATS.square.width * squareScale, height: FORMATS.square.height * squareScale }}>
        <div style={{ transform: `scale(${squareScale})`, transformOrigin: "top left", width: FORMATS.square.width }}>
          {tab === "link" ? (
            <div className="overflow-hidden rounded-[14px] border border-line bg-white" style={{ width: FORMATS.square.width }}>
              <div style={{ height: 300, overflow: "hidden" }}>
                <div style={{ transform: "scale(1)", transformOrigin: "top left" }}>
                  <ShareCard ref={squareRef} card={card} format="square" />
                </div>
              </div>
              <div className="flex flex-col gap-1 border-t border-line px-5 py-4" style={{ fontSize: 22 }}>
                <span className="text-[18px] text-ink-2">{window.location.host}</span>
                <span className="font-bold text-navy">
                  {card.name ? `${card.name.split(" ")[0]} reached a milestone: ` : "A milestone reached: "}
                  {facts.milestone_title}
                </span>
                <span className="text-[19px] text-ink-2">{card.stopLine}</span>
              </div>
            </div>
          ) : (
            <ShareCard ref={squareRef} card={card} format="square" shadow />
          )}
        </div>
      </div>
      <div className={tab === "story" ? "" : "pointer-events-none fixed -left-[9999px] top-0"} style={{ width: FORMATS.story.width * (tab === "story" ? storyScale : 1), height: FORMATS.story.height * (tab === "story" ? storyScale : 1) }}>
        <div style={{ transform: tab === "story" ? `scale(${storyScale})` : "none", transformOrigin: "top left", width: FORMATS.story.width }}>
          <ShareCard ref={storyRef} card={card} format="story" shadow={tab === "story"} />
        </div>
      </div>
    </div>
  );
}

export default function ShareDialog({ milestone, open, onClose, eyebrow = "Milestone saved", onCommunity }) {
  const toast = useToast();
  const titleId = useId();
  const panel = useRef(null);
  const squareRef = useRef(null);
  const storyRef = useRef(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [settings, setSettings] = useState(null);
  const [saved, setSaved] = useState(null); // settings as the server has them
  const [slug, setSlug] = useState(null);
  const [tab, setTab] = useState("square");
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(false); // phone: "Change what's shown"
  const desktop = useIsDesktop();
  const uploadedFor = useRef(null); // the settings the uploaded picture was drawn with
  const closeRef = useRef(onClose); // So typing doesn't re-run the effect below and move focus.
  closeRef.current = onClose;

  useEffect(() => {
    if (!open || !milestone?.id) return;
    setData(null);
    setError(null);
    setTab("square");
    setDetails(false);
    uploadedFor.current = null;
    getShare(milestone.id)
      .then((d) => {
        setData(d);
        setSettings(pick(d));
        setSaved(d.active ? pick(d) : null);
        setSlug(d.active ? d.id : null);
        if (d.active && d.image_url) uploadedFor.current = pick(d);
      })
      .catch(setError);
  }, [open, milestone?.id]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const onKey = (e) => e.key === "Escape" && closeRef.current();
    document.addEventListener("keydown", onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (data) panel.current?.querySelector("button")?.focus();
  }, [data]);

  const set = (key) => (value) => setSettings((s) => ({ ...s, [key]: value }));

  /** Saves the link and its square picture if anything changed; returns the URL. */
  const ensureLink = useCallback(async () => {
    let current = slug;
    if (!current || !saved || !same(saved, settings)) {
      const result = await saveShare(milestone.id, settings);
      current = result.id;
      setSlug(current);
      setSaved(pick(result));
    }
    if (!uploadedFor.current || !same(uploadedFor.current, settings)) {
      const blob = await draw(squareRef.current, "square");
      await uploadShareImage(current, blob);
      uploadedFor.current = { ...settings };
    }
    return shareUrl(current);
  }, [slug, saved, settings, milestone?.id]);

  if (!open) return null;

  const card = data && settings ? cardFrom(data.facts, settings) : null;
  const hasEvidence = (data?.facts.evidence ?? []).length > 0;
  const format = tab === "story" ? "story" : "square";

  async function act(target) {
    if (busy) return;
    setBusy(true);
    // Open the new tab straight away, or the browser may block it.
    const popup = ["whatsapp", "x", "facebook", "linkedin"].includes(target) ? window.open("", "_blank") : null;
    try {
      if (target === "instagram") {
        const blob = await draw(format === "story" ? storyRef.current : squareRef.current, format);
        const file = new File([blob], "becoming-milestone.png", { type: "image/png" });
        ensureLink().catch(() => {});
        if (navigator.canShare?.({ files: [file] })) {
          await copy(settings.caption || "");
          await navigator.share({ files: [file], text: settings.caption || undefined }).catch(() => {});
        } else {
          download(blob, "becoming-milestone.png");
          toast.show("Picture saved. Post it from Instagram on your phone.");
        }
        return;
      }
      const url = await ensureLink();
      const caption = settings.caption || "";
      if (target === "copy") {
        toast.show((await copy(url)) ? "Link copied." : url);
        return;
      }
      if (target === "more") {
        try {
          await navigator.share({ title: "A milestone on Becoming", text: caption || undefined, url });
        } catch (err) {
          if (err?.name !== "AbortError") toast.show((await copy(url)) ? "Link copied." : url);
        }
        return;
      }
      const copied = await copy(caption);
      const links = {
        whatsapp: `https://wa.me/?text=${encodeURIComponent(`${caption} ${url}`.trim())}`,
        x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(caption)}&url=${encodeURIComponent(url)}`,
        facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
        linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
      };
      if (popup) popup.location.href = links[target];
      else window.open(links[target], "_blank", "noopener");
      if (copied && (target === "facebook" || target === "linkedin")) toast.show("Caption copied. Paste it into your post.");
    } catch (err) {
      popup?.close();
      toast.show(err.message || "Something went wrong. Try again.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    try {
      download(await draw(format === "story" ? storyRef.current : squareRef.current, format), "becoming-milestone.png");
    } catch {
      toast.show("We couldn't make the picture. Try again.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
      await stopSharing(slug);
      setSlug(null);
      setSaved(null);
      uploadedFor.current = null;
      toast.show("Your link is off. Anyone who opens it sees nothing.");
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const heading = data?.facts.stop ? `You reached stop ${data.facts.stop}. Want to share it?` : "You reached a milestone. Want to share it?";

  const tabs = (
    <div role="tablist" aria-label="Picture shape" className="flex gap-2">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          onClick={() => setTab(t.id)}
          className={`h-9 rounded-full px-3.5 text-[13px] font-semibold ${tab === t.id ? "bg-navy text-white" : "border border-line bg-white text-navy"}`}
        >
          {desktop || t.id !== "square" ? t.label : "Square"}
        </button>
      ))}
    </div>
  );

  const preview = card && (
    <>
      {tabs}
      <Preview card={card} tab={tab} squareRef={squareRef} storyRef={storyRef} facts={data.facts} />
      <span className="text-xs text-ink-2">
        {tab === "story" ? "1080 × 1920 image" : tab === "square" ? "1080 × 1080 image" : "How the link looks when shared"} · made from your journey
      </span>
    </>
  );

  const settingsBlock = card && (
    <>
      <section className="flex flex-col gap-1.5">
        <Textarea label="Caption" value={settings.caption || ""} rows={3} maxLength={600} onChange={(e) => set("caption")(e.target.value)} />
        <span className="text-xs text-ink-2">Copied for you when you pick an app. Edit it there before posting.</span>
      </section>
      <section className="flex flex-col">
        <h3 className="m-0 border-b border-divider pb-2 text-sm font-semibold text-navy">What to show</h3>
        <div className="divide-y divide-divider">
          <Switch label="Show my name" description="Off shares it anonymously" checked={settings.show_name} onChange={set("show_name")} />
          <Switch label="Show the journey name" description="Off says “my journey”" checked={settings.show_journey} onChange={set("show_journey")} />
          <Switch
            label="Include a link to my Becoming profile"
            description={settings.show_name ? "People who tap it see your public profile" : "Only when your name shows"}
            checked={settings.show_name && settings.show_profile}
            disabled={!settings.show_name}
            onChange={set("show_profile")}
          />
          <Switch
            label="Include my evidence file"
            description={hasEvidence ? "Your evidence stays private unless you turn this on" : "No evidence on this milestone"}
            checked={hasEvidence && settings.show_evidence}
            disabled={!hasEvidence}
            onChange={set("show_evidence")}
          />
        </div>
      </section>
    </>
  );

  const linkState = slug && (
    <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
      <span>Your link is on: anyone with it can see this milestone.</span>
      <button type="button" onClick={turnOff} disabled={busy} className="font-semibold text-navy underline-offset-2 hover:underline">
        Turn off the link
      </button>
    </p>
  );

  const community = onCommunity && (
    <button type="button" onClick={onCommunity} className="self-start text-[13px] font-semibold text-navy underline-offset-2 hover:underline">
      Or post it in your Becoming community
    </button>
  );

  const loading = error ? (
    <p className="m-0 p-8 text-sm text-ink-2">{error.message}</p>
  ) : (
    <div className="flex flex-col gap-4 p-6 md:flex-row md:p-8">
      <Skeleton className="h-[440px] md:w-[488px]" rounded="rounded-card" />
      <Skeleton className="h-[440px] flex-1" rounded="rounded-card" />
    </div>
  );

  const PHONE_APPS = [
    { id: "whatsapp", label: "WhatsApp", icon: MessageCircle, tone: "bg-[#2E8B57]" },
    { id: "instagram", label: "Instagram", icon: ImageIcon, tone: "bg-[#B4568A]" },
    { id: "linkedin", label: "LinkedIn", icon: Users, tone: "bg-[#24396F]" },
    { id: "x", label: "X", icon: Type, tone: "bg-[#1F1D2B]" },
    { id: "more", label: "More", icon: MoreHorizontal, tone: "bg-[#8E8B94]" },
  ];

  if (!desktop)
    return createPortal(
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-cream">
        <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
          <h2 id={titleId} className="m-0 font-display text-[24px] font-extrabold tracking-[-0.02em] text-navy">
            {details ? "What's shown" : "Share your milestone"}
          </h2>
          <button type="button" onClick={details ? () => setDetails(false) : onClose} aria-label={details ? "Back" : "Close"} className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-ink-2">
            <X size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        {!card ? (
          loading
        ) : details ? (
          <div className="flex flex-col gap-4 px-4 pb-8 pt-2">
            {settingsBlock}
            {linkState}
            <Button size="lg" className="w-full" onClick={() => setDetails(false)}>
              Done
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-1 flex-col items-center gap-4 px-4 pb-6 pt-2">{preview}</div>
            <section className="pb-safe flex flex-col gap-4 rounded-t-sheet bg-white px-4 pt-3 shadow-hero">
              <span className="mx-auto h-1 w-10 rounded-full bg-[#E9DCCB]" aria-hidden="true" />
              <span className="text-center text-[13px] text-ink-2">{heading}</span>
              <div className="flex justify-between gap-1">
                {PHONE_APPS.map(({ id, label, icon: Icon, tone }) => (
                  <button key={id} type="button" disabled={busy} onClick={() => act(id)} className="flex w-[64px] flex-col items-center gap-1.5 text-[12px] text-navy disabled:opacity-60">
                    <span className={`flex h-[54px] w-[54px] items-center justify-center rounded-[16px] text-white ${tone}`} aria-hidden="true">
                      <Icon size={20} strokeWidth={1.8} />
                    </span>
                    {label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Button variant="secondary" size="lg" className="!border-2 !border-navy" onClick={save} disabled={busy}>
                  <Download size={16} strokeWidth={1.8} aria-hidden="true" />
                  Save image
                </Button>
                <Button variant="secondary" size="lg" className="!border-2 !border-navy" onClick={() => act("copy")} disabled={busy}>
                  <Link2 size={16} strokeWidth={1.8} aria-hidden="true" />
                  Copy link
                </Button>
              </div>
              <button type="button" onClick={() => setDetails(true)} className="text-sm font-semibold text-coral">
                Change what&rsquo;s shown
              </button>
              {community && <div className="flex justify-center">{community}</div>}
              <div className="pb-3" />
            </section>
          </>
        )}
      </div>,
      document.body
    );

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-navy/40" aria-hidden="true" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} className="relative flex max-h-[94vh] w-full max-w-[1120px] flex-col overflow-y-auto rounded-[28px] bg-white shadow-hero">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full text-ink-3 hover:bg-hover">
          <X size={18} strokeWidth={1.7} aria-hidden="true" />
        </button>
        {!card ? (
          loading
        ) : (
          <div className="flex gap-8 p-8">
            <div className="flex w-[488px] flex-none flex-col items-center gap-4 self-start rounded-[24px] bg-[#FDF3E8] p-6">{preview}</div>
            <div className="flex min-w-0 flex-1 flex-col gap-4">
              <div className="flex items-start gap-3.5 pr-10">
                <span className="flex h-14 w-14 flex-none items-center justify-center rounded-[16px] bg-[#FBE3D8] text-coral" aria-hidden="true">
                  <Flag size={22} strokeWidth={1.8} />
                </span>
                <span className="flex flex-col">
                  <span className="text-xs font-bold uppercase tracking-[0.06em] text-coral">{eyebrow}</span>
                  <h2 id={titleId} className="m-0 font-display text-[32px] font-extrabold leading-[1.1] tracking-[-0.02em] text-navy">
                    {heading}
                  </h2>
                </span>
              </div>
              <section className="flex flex-col gap-2">
                <h3 className="m-0 text-sm font-semibold text-navy">Share to</h3>
                <div className="grid grid-cols-3 gap-2">
                  {TARGETS.map(({ id, label, hint, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      disabled={busy}
                      onClick={() => act(id)}
                      className="flex flex-col items-center gap-1 rounded-[14px] border border-line bg-white px-2 py-3.5 text-navy hover:bg-hover disabled:opacity-60"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FDF0E6]" aria-hidden="true">
                        <Icon size={17} strokeWidth={1.7} />
                      </span>
                      <span className="text-[13px] font-semibold">{label}</span>
                      {hint && <span className="text-[11px] text-ink-2">{hint}</span>}
                    </button>
                  ))}
                </div>
                {community}
              </section>
              {settingsBlock}
              <div className="flex flex-wrap items-center gap-2.5">
                <Button variant="secondary" size="lg" className="!border-2 !border-navy" onClick={save} disabled={busy}>
                  <Download size={16} strokeWidth={1.8} aria-hidden="true" />
                  Download image
                </Button>
                <Button variant="secondary" size="lg" className="!border-2 !border-navy" onClick={onClose}>
                  Not now
                </Button>
              </div>
              {linkState}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
