import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Lock, RefreshCw, Sparkles } from "lucide-react";
import { Button, LoadError, Skeleton, useToast } from "../../components/ui";
import { useAdmin } from "./AdminLayout";
import { CARD, H2, PageHeader } from "./adminParts";
import { dismissInsight, draftWithAI, getInsights, refreshInsights } from "./adminService";

const CHIP = "rounded-full bg-[#F1E7DC] px-2.5 py-1 text-xs font-bold text-navy";
const AI_CHIP = "inline-flex items-center gap-1.5 rounded-full bg-[#EEE6F7] px-2.5 py-1 text-xs font-bold text-[#4B2A86]";
const time = (v) => new Date(v).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" });

function Privacy({ min }) {
  return (
    <p className="m-0 flex gap-3 rounded-[18px] border border-dashed border-[#D9CBEA] px-4 py-3.5 text-meta text-ink-2">
      <Lock size={15} strokeWidth={1.8} className="mt-0.5 flex-none" aria-hidden="true" />
      <span>
        Admin insights only use counts and patterns across groups of at least {min} members. They never read journals, private boards, private journeys or messages. They
        suggest, and people decide: nothing about any member changes automatically. Only Super admins and Analysts can see this page.
      </span>
    </p>
  );
}

/** AdminAI.html: what Becoming AI notices across the platform. */
export default function AdminInsights() {
  const { relock } = useAdmin();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState("");
  const [draft, setDraft] = useState(null);

  const load = useCallback(() => {
    setError(false);
    getInsights()
      .then((d) => {
        setData(d);
        setDraft(d.draft);
      })
      .catch((err) => {
        relock(err);
        setError(true);
      });
  }, [relock]);
  useEffect(() => {
    load();
  }, [load]);

  async function refresh() {
    setBusy("refresh");
    try {
      const d = await refreshInsights();
      setData(d);
      setDraft(d.draft);
      toast.show("Insights updated.");
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy("");
    }
  }

  async function notUseful(card) {
    setData((d) => ({ ...d, insights: d.insights.filter((i) => i.id !== card.id), dismissed: d.dismissed + 1 }));
    try {
      await dismissInsight(card.id);
      toast.show("Hidden. Thanks, that helps.");
    } catch (err) {
      relock(err);
      load();
    }
  }

  // "Draft a campaign": Becoming AI writes a message for the group, then the builder opens with it.
  async function draftCampaign(card) {
    setBusy(card.id);
    try {
      const d = await draftWithAI({ audience_key: card.audience, idea: card.idea || card.title });
      navigate("/admin/engagement/campaigns/new", { state: { audience: { key: card.audience }, draft: d } });
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
      setBusy("");
    }
  }

  async function another() {
    setBusy("another");
    try {
      const d = await draftWithAI({ audience_key: draft.audience, idea: `Something different from: ${draft.subject}` });
      setDraft({ ...draft, ...d });
    } catch (err) {
      relock(err);
      toast.show(err.message, { tone: "error" });
    } finally {
      setBusy("");
    }
  }

  if (error && !data) return <LoadError what="AI insights" onRetry={load} />;

  return (
    <>
      <PageHeader
        title="AI insights"
        intro="What Becoming AI notices across the platform, with possible reasons and ideas to try. Separate from members' personal companion."
        actions={
          data && (
            <div className="hidden items-center gap-2 md:flex">
              <span className={AI_CHIP}>
                <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
                Updated today, {time(data.generated_at)}
              </span>
              <Button variant="secondary" size="sm" onClick={refresh} disabled={Boolean(busy) || data.refreshes_left === 0} title={data.refreshes_left === 0 ? "New insights come tomorrow" : undefined}>
                <RefreshCw size={15} strokeWidth={1.8} aria-hidden="true" className={busy === "refresh" ? "animate-spin" : ""} />
                {busy === "refresh" ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
          )
        }
      />
      {!data ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-32 rounded-[22px]" />
          <p className="m-0 text-sm text-ink-2">Becoming AI is looking at today's numbers. This can take a few seconds.</p>
          <Skeleton className="h-72 rounded-[22px]" />
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <section aria-labelledby="para-h" className="rounded-[22px] bg-navy p-5">
            <h2 id="para-h" className="m-0 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-[#F2A93B]">
              <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
              This month in one paragraph
            </h2>
            <p className="m-0 mt-2 text-[15px] leading-relaxed text-white md:text-base">{data.summary}</p>
          </section>
          <div className="hidden md:block">
            <Privacy min={data.min_group} />
          </div>
          {!data.ai && (
            <p className="m-0 rounded-[18px] bg-[#FDF0D5] px-4 py-3 text-sm text-[#6E4210]">
              Becoming AI isn't set up yet, so this shows the numbers in plain words, without possible reasons or ideas.
            </p>
          )}

          <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_400px]">
            <div className="flex min-w-0 flex-col gap-5">
              {data.insights.length === 0 && (
                <section className={`${CARD} p-5`}>
                  <h2 className={H2}>Nothing to point out yet</h2>
                  <p className="m-0 mt-2 text-sm text-ink-2">
                    Insights need groups of at least {data.min_group} members, so nobody can be picked out. As Becoming grows, patterns will show up here.
                    {data.dismissed > 0 && ` ${data.dismissed} you marked "Not useful" today ${data.dismissed === 1 ? "is" : "are"} hidden.`}
                  </p>
                </section>
              )}
              {data.insights.map((card) => (
                <article key={card.id} className={`${CARD} flex flex-col gap-3 p-5`}>
                  <div className="flex items-center justify-between gap-3">
                    <span className={CHIP}>{card.area}</span>
                    <span className="text-xs text-ink-2">Last 30 days</span>
                  </div>
                  <h2 className="m-0 font-display text-xl font-extrabold leading-snug tracking-[-0.01em] text-navy">{card.title}</h2>
                  <p className="m-0 text-sm leading-relaxed text-navy">{card.body}</p>
                  {card.reasons.length > 0 && (
                    <div className="rounded-[14px] bg-[#FDF3EA] px-4 py-3">
                      <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-ink-2">Possible reasons (not confirmed)</p>
                      <ul className="m-0 mt-1.5 pl-5 text-sm text-navy">
                        {card.reasons.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {card.idea && (
                    <p className="m-0 flex items-start gap-2 text-sm font-bold text-navy">
                      <ArrowRight size={16} strokeWidth={1.8} className="mt-0.5 flex-none text-[#5B3A9C]" aria-hidden="true" />
                      {card.idea}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {card.audience && data.can_draft && (
                      <button
                        type="button"
                        onClick={() => draftCampaign(card)}
                        disabled={Boolean(busy)}
                        className="inline-flex min-h-11 items-center rounded-full bg-[#EEE6F7] px-4 text-sm font-bold text-[#4B2A86] hover:bg-[#E4D8F3] disabled:opacity-50"
                      >
                        {busy === card.id ? "Drafting…" : "Draft a campaign"}
                      </button>
                    )}
                    <Button variant="secondary" size="sm" to={`/admin/analytics#${card.see}`}>
                      See the data
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => notUseful(card)} className="text-ink-2">
                      Not useful
                    </Button>
                  </div>
                </article>
              ))}
              <div className="md:hidden">
                <Privacy min={data.min_group} />
              </div>
            </div>

            <aside className="hidden flex-col gap-5 md:flex">
              {draft && data.can_draft && (
                <section aria-labelledby="draft-h" className="flex flex-col gap-3 rounded-[22px] bg-[#F3EDFA] p-5">
                  <h2 id="draft-h" className={AI_CHIP + " self-start"}>
                    <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
                    Draft message
                  </h2>
                  <p className="m-0 text-sm text-ink-2">For: {draft.for}</p>
                  <div className="rounded-[16px] bg-white p-4">
                    <p className="m-0 text-sm font-bold text-navy">{draft.subject}</p>
                    <p className="m-0 mt-1 whitespace-pre-line text-sm leading-relaxed text-navy">{draft.body}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => navigate("/admin/engagement/campaigns/new", { state: { audience: { key: draft.audience }, draft } })}>
                      Use in campaign
                    </Button>
                    <Button variant="secondary" size="sm" onClick={another} disabled={Boolean(busy)}>
                      {busy === "another" ? "Writing…" : "Try another"}
                    </Button>
                  </div>
                  <p className="m-0 text-xs text-ink-2">Nothing is sent until an admin reviews and schedules it.</p>
                </section>
              )}
              {data.programme_ideas.length > 0 && (
                <section aria-labelledby="ideas-h" className={`${CARD} p-5`}>
                  <h2 id="ideas-h" className={H2}>
                    Programme ideas
                  </h2>
                  <ul className="m-0 mt-3 flex list-none flex-col p-0">
                    {data.programme_ideas.map((p) => (
                      <li key={p.title} className="border-t border-divider py-3.5">
                        <div className="text-sm font-bold text-navy">{p.title}</div>
                        <div className="text-xs text-ink-2">{p.body}</div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </aside>
          </div>
        </div>
      )}
    </>
  );
}
