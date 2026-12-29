import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import PhoneBackBar from "../../../components/layout/PhoneBackBar";
import { Button, Input, Select, Textarea, useToast } from "../../../components/ui";
import { CATEGORIES } from "../../../lib/categories";
import { CARD } from "../CommunityLayout";
import { getCircles } from "../communityService";
import { createChallenge } from "./challengeService";

const LENGTHS = [7, 14, 21, 30];
const EMPTY = { title: "", description: "", category: "", days: "", start_date: "", activity: "", prompt: "", rules: "", circle_id: "" };

function localIso(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function validate(form) {
  const errors = {};
  if (form.title.trim().length < 5) errors.title = "Give the challenge a title of at least 5 characters.";
  if (!form.category) errors.category = "Choose a development category.";
  if (!form.days) errors.days = "Choose how long it runs.";
  if (!form.start_date) errors.start_date = "Choose a start date.";
  if (form.activity.trim().length < 5) errors.activity = "Say what people do each day (at least 5 characters).";
  const rules = form.rules.split("\n").filter((r) => r.trim());
  if (rules.length > 5) errors.rules = "Keep it to 5 rules or fewer.";
  else if (rules.some((r) => r.trim().length > 100)) errors.rules = "Keep each rule under 100 characters.";
  return errors;
}

function Section({ title, aside, children }) {
  return (
    <section className={`flex flex-col gap-4 px-4 py-5 md:px-5 ${CARD}`}>
      <h2 className="m-0 flex items-baseline gap-2 font-display text-base font-bold text-navy">
        {title}
        {aside && <span className="font-sans text-xs font-normal text-ink-3">{aside}</span>}
      </h2>
      {children}
    </section>
  );
}

/** /community/challenges/new. No design of its own: built from PRD 21.3 in the CreateCircle style. */
export default function ChallengeFormPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  // From a circle's Activities page: that circle is already chosen.
  const [form, setForm] = useState(() => ({ ...EMPTY, circle_id: params.get("circle") ?? "" }));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [circles, setCircles] = useState([]);
  const today = new Date();
  const latest = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 60);

  useEffect(() => {
    getCircles({ tab: "mine" })
      .then((data) => setCircles(Array.isArray(data) ? data : data.circles ?? []))
      .catch(() => setCircles([]));
  }, []);

  const set = (key) => (event) => {
    setForm((f) => ({ ...f, [key]: event.target.value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function submit(event) {
    event.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`challenge-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setSaving(true);
    try {
      const saved = await createChallenge({
        title: form.title.trim(),
        description: form.description.trim() || null,
        category: form.category,
        days: Number(form.days),
        start_date: form.start_date,
        activity: form.activity.trim(),
        prompt: form.prompt.trim() || null,
        rules: form.rules.split("\n").map((r) => r.trim()).filter(Boolean),
        circle_id: form.circle_id || null,
      });
      toast.show("Your challenge is ready. You've joined it too.");
      navigate(`/community/challenges/${saved.id}`, { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PhoneBackBar title="Create challenge" fallback="/community/challenges" />
      <form onSubmit={submit} noValidate className="mx-auto flex max-w-[742px] flex-col gap-3.5 px-4 pb-10 pt-4 md:px-4 md:pb-16 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/community" className="text-ink-3">
            Community
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <Link to="/community/challenges" className="text-ink-3">
            Challenges
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-navy" aria-current="page">
            Create
          </span>
        </nav>
        <h1 className="m-0 hidden font-display text-[26px] font-bold tracking-[-0.02em] text-navy md:block">Create a challenge</h1>

        <Section title="About the challenge">
          <Input id="challenge-title" label="Title" placeholder="e.g. 30 Days of Reading" value={form.title} onChange={set("title")} maxLength={80} error={errors.title} />
          <Textarea id="challenge-description" label="Description" hint="Optional. What it's about and who it's for." value={form.description} onChange={set("description")} maxLength={600} rows={3} />
          <Select id="challenge-category" label="Development category" value={form.category} onChange={set("category")} error={errors.category}>
            <option value="">Choose a category</option>
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </Select>
        </Section>

        <Section title="When">
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 text-sm font-semibold text-navy">How long</legend>
            <div id="challenge-days" tabIndex={-1} className="flex flex-wrap gap-2">
              {LENGTHS.map((n) => (
                <label key={n} className={`cursor-pointer rounded-full border px-4 py-2 text-sm ${String(n) === form.days ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:bg-hover"}`}>
                  <input type="radio" name="days" value={n} checked={String(n) === form.days} onChange={set("days")} className="sr-only" />
                  {n} days
                </label>
              ))}
            </div>
            {errors.days && <p className="m-0 text-xs text-danger">{errors.days}</p>}
          </fieldset>
          <Input
            id="challenge-start_date"
            type="date"
            label="Start date"
            hint="Everyone starts together on this day."
            min={localIso(today)}
            max={localIso(latest)}
            value={form.start_date}
            onChange={set("start_date")}
            error={errors.start_date}
          />
        </Section>

        <Section title="Each day">
          <Input id="challenge-activity" label="Daily activity" placeholder="e.g. Read for 20 minutes" value={form.activity} onChange={set("activity")} maxLength={200} error={errors.activity} />
          <Input id="challenge-prompt" label="Check-in question" hint="Optional. Shown above the check-in box." placeholder="e.g. What did you read today?" value={form.prompt} onChange={set("prompt")} maxLength={100} />
          <Textarea
            id="challenge-rules"
            label="Rules"
            hint={`Optional. One per line, up to 5. "Complete at least 80% of the days" is added for you.`}
            value={form.rules}
            onChange={set("rules")}
            rows={3}
            error={errors.rules}
          />
        </Section>

        <Section title="Who can join">
          <Select id="challenge-circle_id" label="Visibility" value={form.circle_id} onChange={set("circle_id")} hint="A circle challenge is only seen by that circle's members.">
            <option value="">Everyone on Becoming</option>
            {circles.map((c) => (
              <option key={c.id} value={c.id}>
                Members of {c.name}
              </option>
            ))}
          </Select>
        </Section>

        <div className="flex justify-end gap-2">
          <Button to="/community/challenges" variant="secondary">
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Creating…" : "Create challenge"}
          </Button>
        </div>
      </form>
    </>
  );
}
