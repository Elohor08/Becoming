import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Copy } from "lucide-react";
import { LoadError, Skeleton, useToast } from "../../components/ui";
import { useAdmin } from "./AdminLayout";
import LineChart from "./LineChart";
import { CARD, H2 } from "./adminParts";
import { getVisitors } from "./adminService";

const SITE = "https://becominghq.vercel.app";
const CHANNEL_NAMES = { whatsapp: "WhatsApp", instagram: "Instagram", x: "X", linkedin: "LinkedIn", tiktok: "TikTok", facebook: "Facebook" };

/**
 * Step 56: visitors to the public pages, how far they got and where they
 * came from. Anonymous: a random code per browser, no names, no cookies.
 */
export default function AdminVisitors({ days }) {
  const { relock } = useAdmin();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const shown = Math.min(days, 90);

  const load = useCallback(() => {
    setError("");
    getVisitors(shown)
      .then(setData)
      .catch((err) => (relock(err), setError(err.message)));
  }, [shown, relock]);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <section aria-labelledby="visitors-title" className={`${CARD} flex flex-col gap-4 p-5`}>
      <div className="flex flex-col gap-0.5">
        <h2 id="visitors-title" className={H2}>
          Visitors
        </h2>
        <span className="text-meta text-ink-2">
          People who found Becoming in the last {shown} days. Anonymous: no names, no cookies.
        </span>
      </div>
      {error && !data ? (
        <LoadError what="visitors" onRetry={load} />
      ) : !data ? (
        <Skeleton className="h-[260px] w-full rounded-2xl" />
      ) : (
        <>
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-2">
              <h3 className="m-0 text-sm font-bold text-navy">Visitors per day</h3>
              <LineChart title="Visitors per day" data={data.series} height={210} lines={[{ key: "visitors", label: "Visitors", color: "#E8553A" }]} />
            </div>
            <Path steps={data.funnel} />
          </div>
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Sources rows={data.sources} />
            <ShareLinks channels={data.channels} />
          </div>
        </>
      )}
    </section>
  );
}

// "Visited Becoming" reads as "visited Becoming" mid-sentence.
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

function Path({ steps }) {
  let drop = null;
  for (let i = 1; i < steps.length; i++) {
    const lost = steps[i - 1].count - steps[i].count;
    if (lost > 0 && (!drop || lost > drop.lost)) drop = { lost, from: steps[i - 1].label, to: steps[i].label };
  }
  return (
    <div className="flex flex-col gap-2.5">
      <h3 className="m-0 text-sm font-bold text-navy">From visit to member</h3>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {steps.map((s) => (
          <li key={s.key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-meta">
              <span className="font-semibold text-navy">{s.label}</span>
              <span className="text-ink-2">
                <strong className="text-navy">{s.count.toLocaleString()}</strong> · {s.share}%
              </span>
            </div>
            <span className="block h-2 overflow-hidden rounded-full bg-[#F3E6DA]" aria-hidden="true">
              <span className="block h-full rounded-full bg-coral" style={{ width: `${Math.max(s.count ? 2 : 0, s.share)}%` }} />
            </span>
          </li>
        ))}
      </ol>
      {drop && (
        <p className="m-0 rounded-2xl bg-[#FFF4EA] px-3.5 py-2.5 text-meta text-navy">
          Most people stop between <strong>{lower(drop.from)}</strong> and <strong>{lower(drop.to)}</strong>: {drop.lost.toLocaleString()}{" "}
          {drop.lost === 1 ? "person" : "people"}.
        </p>
      )}
      <Link to="/admin/analytics" className="inline-flex items-center gap-1.5 text-meta font-semibold text-coral no-underline hover:underline">
        Which setup screen do members stop on?
        <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
      </Link>
    </div>
  );
}

function Sources({ rows }) {
  const most = Math.max(1, ...rows.map((r) => r.visitors));
  return (
    <div className="flex flex-col gap-2.5">
      <h3 className="m-0 text-sm font-bold text-navy">Where they came from</h3>
      {rows.length === 0 ? (
        <p className="m-0 text-meta text-ink-2">No visitors yet. Share one of your links to start.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {rows.map((r) => (
            <li key={r.source} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-meta">
                <span className="font-semibold text-navy">{r.label}</span>
                <span className="text-right text-ink-2">
                  <strong className="text-navy">{r.visitors.toLocaleString()}</strong> {r.visitors === 1 ? "visitor" : "visitors"} · {r.accounts.toLocaleString()}{" "}
                  {r.accounts === 1 ? "sign-up" : "sign-ups"}
                </span>
              </div>
              <span className="block h-2 overflow-hidden rounded-full bg-[#F3E6DA]" aria-hidden="true">
                <span className="block h-full rounded-full bg-navy" style={{ width: `${Math.max(2, Math.round((r.visitors / most) * 100))}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ShareLinks({ channels }) {
  const toast = useToast();
  async function copy(url) {
    try {
      await navigator.clipboard.writeText(url);
      toast.show("Link copied.");
    } catch {
      toast.show("Couldn't copy. Press and hold the link to copy it.", { tone: "error" });
    }
  }
  return (
    <div className="flex flex-col gap-2.5">
      <h3 className="m-0 text-sm font-bold text-navy">Your share links</h3>
      <p className="m-0 text-meta text-ink-2">
        Use these in your posts to see which one brings people. Make your own by changing the end, like <strong className="text-navy">?from=church</strong>.
      </p>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {channels.map((c) => {
          const url = `${SITE}/?from=${c}`;
          return (
            <li key={c} className="flex items-center gap-2 rounded-2xl bg-[#FBF3EA] py-1.5 pl-3.5 pr-1.5">
              <span className="w-[76px] flex-none text-meta font-semibold text-navy">{CHANNEL_NAMES[c] || c}</span>
              <span className="min-w-0 flex-1 truncate text-meta text-ink-2">{url.replace("https://", "")}</span>
              <button
                type="button"
                onClick={() => copy(url)}
                aria-label={`Copy the ${CHANNEL_NAMES[c] || c} link`}
                className="flex h-9 flex-none items-center gap-1.5 rounded-full bg-white px-3 text-xs font-bold text-navy hover:bg-hover"
              >
                <Copy size={13} strokeWidth={2} aria-hidden="true" />
                Copy
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
