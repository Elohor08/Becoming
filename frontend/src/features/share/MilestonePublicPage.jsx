import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FileText, Heart } from "lucide-react";
import SunLogo from "../../components/brand/SunLogo";
import { Button, Skeleton, useToast } from "../../components/ui";
import { getToken } from "../../services/session";
import ShareCard, { FORMATS } from "./ShareCard";
import { cheerShare, evidenceUrl, getPublicShare } from "./shareService";

/**
 * A shared milestone, for anyone with the link (design/screens/04
 * MilestonePublic). Works without an account; cheering needs one.
 */
function useWidth() {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const update = () => setWidth(window.innerWidth);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return width;
}

export default function MilestonePublicPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const width = useWidth();
  const [data, setData] = useState(null);
  const [missing, setMissing] = useState(false);
  const [cheered, setCheered] = useState(false);
  const signedIn = Boolean(getToken());

  useEffect(() => {
    getPublicShare(slug)
      .then((d) => {
        setData(d);
        document.title = `${d.preview.title} · Becoming`;
      })
      .catch(() => setMissing(true));
  }, [slug]);

  async function cheer() {
    if (!signedIn) {
      navigate("/login", { state: { from: `/m/${slug}`, message: "Log in to cheer them on." } });
      return;
    }
    try {
      const result = await cheerShare(slug);
      setCheered(true);
      setData((d) => ({ ...d, cheers: result.cheers }));
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    }
  }

  const cardWidth = Math.min(480, width - 32);
  const scale = cardWidth / FORMATS.square.width;
  const who = data?.first_name;

  return (
    <div className="min-h-screen bg-cream">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-[1000px] items-center justify-between gap-3 px-4 py-3 md:px-6">
          <SunLogo to="/" />
          <div className="flex gap-2">
            {!signedIn && (
              <Button to="/login" variant="secondary" size="sm" className="!border-2 !border-navy max-md:hidden">
                Log in
              </Button>
            )}
            <Button to={signedIn ? "/home" : "/signup"} variant="accent" size="sm">
              {signedIn ? "Open Becoming" : "Join Becoming"}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1000px] flex-col gap-6 px-4 py-6 md:flex-row md:items-start md:gap-7 md:px-6 md:py-8">
        {missing ? (
          <section className="flex flex-col gap-3 py-10">
            <h1 className="m-0 font-display text-[32px] font-extrabold tracking-[-0.03em] text-navy">This link isn&rsquo;t shared any more.</h1>
            <p className="m-0 text-[15px] text-ink-2">The person who shared it may have turned it off.</p>
            <Button to="/" variant="accent" className="self-start">
              See what Becoming is
            </Button>
          </section>
        ) : !data ? (
          <Skeleton className="h-[480px] w-full max-w-[480px]" rounded="rounded-card" />
        ) : (
          <>
            <div className="flex-none self-center md:self-start" style={{ width: cardWidth, height: cardWidth }}>
              <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: FORMATS.square.width }}>
                <ShareCard
                  card={{ stopLine: data.stop_line, title: data.milestone_title, date: data.date_label, name: data.name, initials: data.initials, identity: data.identity }}
                  format="square"
                  shadow
                />
              </div>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-4">
              <span className="text-xs font-bold uppercase tracking-[0.06em] text-coral">Milestone reached{data.date_label ? ` · ${data.date_label}` : ""}</span>
              <h1 className="m-0 font-display text-[30px] font-extrabold leading-[1.05] tracking-[-0.03em] text-navy md:text-[40px]">
                {who ? `${who} reached a milestone.` : "A milestone, reached."}
              </h1>
              <p className="m-0 text-[15px] text-ink">
                {data.caption || `${data.stop_line}.`}
              </p>
              <div className="flex flex-wrap gap-2.5">
                <Button size="lg" onClick={cheer} disabled={cheered}>
                  <Heart size={16} strokeWidth={1.8} aria-hidden="true" className={cheered ? "fill-current" : ""} />
                  {cheered ? "Cheered" : who ? `Cheer ${who} on` : "Cheer them on"}
                  {data.cheers > 0 && <span className="font-normal opacity-80">· {data.cheers}</span>}
                </Button>
                {data.username && (
                  <Button to={`/u/${data.username}`} variant="secondary" size="lg" className="!border-2 !border-navy">
                    See {who}&rsquo;s profile
                  </Button>
                )}
              </div>

              {data.evidence.length > 0 && (
                <section className="flex flex-col gap-2 rounded-card bg-white p-5 shadow-[0_10px_30px_rgba(20,33,61,.06)]">
                  <h2 className="m-0 text-sm font-semibold text-navy">Evidence</h2>
                  {data.evidence.map((e) => (
                    <a key={e.id} href={evidenceUrl(data.id, e.id)} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-navy">
                      <FileText size={15} strokeWidth={1.8} aria-hidden="true" />
                      {e.name || "Evidence"}
                    </a>
                  ))}
                </section>
              )}

              {!signedIn && (
                <section className="flex flex-col gap-2.5 rounded-card bg-white p-5 shadow-[0_10px_30px_rgba(20,33,61,.06)]">
                  <h2 className="m-0 font-display text-xl font-bold tracking-[-0.02em] text-navy">Who are you becoming?</h2>
                  <p className="m-0 text-sm text-ink-2">Becoming turns what you want to become into a path you can see, one small step a day.</p>
                  <Button to="/signup" variant="accent" className="self-start">
                    Start your journey, free
                  </Button>
                </section>
              )}
              <Link to="/" className="text-xs text-ink-2">
                What is Becoming?
              </Link>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
