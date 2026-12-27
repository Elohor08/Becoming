import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import PhoneBackBar from "../../../components/layout/PhoneBackBar";
import { Avatar, Button, Checkbox, Dialog, Input, LoadError, Select, Skeleton, Textarea, useToast } from "../../../components/ui";
import { CATEGORIES } from "../../../lib/categories";
import { useAccount } from "../../auth/AccountContext";
import { CARD } from "../CommunityLayout";
import { createCircle, deleteCircle, getCircle, updateCircle } from "../communityService";
import { CIRCLE_COLOURS } from "./circleStyle";

const EMPTY = {
  name: "",
  purpose: "",
  category: "",
  based_on: "interest",
  topic: "",
  colour: "blue",
  rules: "",
  rules_required: false,
  visibility: "public",
  join_question: "",
  weekly_checkins: false,
};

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

function Radio({ name, value, checked, onChange, label, description }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="mt-0.5 h-5 w-5 flex-none accent-navy" />
      <span className="flex flex-col">
        <span className="text-sm text-navy">{label}</span>
        <span className="text-xs text-ink-3">{description}</span>
      </span>
    </label>
  );
}

function validate(form) {
  const errors = {};
  if (form.name.trim().length < 3) errors.name = "Give your circle a name of at least 3 characters.";
  if (form.purpose.trim().length < 10) errors.purpose = "Say in a sentence what the circle is for (at least 10 characters).";
  if (!form.category) errors.category = "Choose a development category.";
  if (form.based_on === "journey" && !form.topic.trim()) errors.topic = "Name the journey this circle is about.";
  return errors;
}

/**
 * /community/circles/new and /community/circles/:id/edit
 * (CreateCircle.html, CreateCircleM.html).
 */
export default function CircleFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAccount();
  const [form, setForm] = useState(EMPTY);
  const [circle, setCircle] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function load() {
    setLoadError(null);
    getCircle(id)
      .then((c) => {
        setCircle(c);
        setForm({
          name: c.name,
          purpose: c.purpose,
          category: c.category,
          based_on: c.based_on,
          topic: c.topic ?? "",
          colour: c.colour,
          rules: c.rules_text ?? "",
          rules_required: c.rules_required,
          visibility: c.visibility,
          join_question: c.join_question ?? "",
          weekly_checkins: c.weekly_checkins,
        });
      })
      .catch(setLoadError);
  }
  useEffect(() => {
    if (editing) load();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (key) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function submit(event) {
    event.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`circle-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setSaving(true);
    const body = {
      ...form,
      topic: form.based_on === "journey" ? form.topic.trim() : null,
      join_question: form.visibility === "private" ? form.join_question.trim() || null : null,
      rules: form.rules.trim() || null,
      rules_required: form.rules_required && Boolean(form.rules.trim()),
    };
    try {
      const saved = editing ? await updateCircle(id, body) : await createCircle(body);
      toast.show(editing ? "Circle updated." : "Your circle is ready. Invite people by sharing its page.");
      navigate(`/community/circles/${saved.id}`, { replace: editing });
    } catch (err) {
      if (err.status === 409) {
        setErrors({ name: err.message });
        document.getElementById("circle-name")?.focus();
      } else {
        toast.show(err.message, { tone: "error" });
      }
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await deleteCircle(id);
      toast.show("Circle deleted.");
      navigate("/community/circles?tab=mine", { replace: true });
    } catch (err) {
      toast.show(err.message, { tone: "error" });
      setDeleting(false);
    }
  }

  const title = editing ? "Circle settings" : "Create a Growth Circle";
  const back = editing ? `/community/circles/${id}` : "/community/circles";

  if (editing && loadError) {
    return (
      <>
        <PhoneBackBar title={title} fallback={back} />
        <div className={`mx-4 my-4 md:mx-auto md:my-10 md:max-w-[710px] ${CARD}`}>
          <LoadError what="this circle" onRetry={load} />
        </div>
      </>
    );
  }
  if (editing && !circle) {
    return (
      <div className="mx-auto flex max-w-[710px] flex-col gap-3 p-4 md:px-0 md:pt-10" aria-hidden="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[420px] w-full" rounded="rounded-card" />
      </div>
    );
  }
  if (editing && !circle.can_manage) {
    return (
      <>
        <PhoneBackBar title={title} fallback={back} />
        <div className={`mx-4 my-4 px-5 py-6 md:mx-auto md:my-10 md:max-w-[710px] ${CARD}`}>
          <p className="m-0 text-sm text-ink-2">Only the circle's owner and admins can change its settings.</p>
          <Button to={back} variant="secondary" size="sm" className="mt-4">
            Back to the circle
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <PhoneBackBar title={title} fallback={back} />
      <form onSubmit={submit} noValidate className="mx-auto flex max-w-[742px] flex-col gap-3.5 px-4 pb-10 pt-4 md:px-4 md:pb-16 md:pt-5">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-meta text-ink-3 md:flex">
          <Link to="/community" className="text-ink-3">
            Community
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          <Link to="/community/circles" className="text-ink-3">
            Growth Circles
          </Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
          {editing && (
            <>
              <Link to={back} className="text-ink-3">
                {circle.name}
              </Link>
              <ChevronRight size={14} strokeWidth={1.7} aria-hidden="true" />
            </>
          )}
          <span className="text-navy" aria-current="page">
            {editing ? "Settings" : "Create"}
          </span>
        </nav>
        <h1 className="m-0 hidden font-display text-[26px] font-bold tracking-[-0.02em] text-navy md:block">{title}</h1>

        <Section title="About the circle">
          <Input id="circle-name" label="Circle name" value={form.name} onChange={set("name")} maxLength={60} error={errors.name} />
          <Textarea
            id="circle-purpose"
            label="Purpose"
            rows={3}
            value={form.purpose}
            onChange={set("purpose")}
            maxLength={300}
            hint="Shown at the top of the circle and in discovery."
            error={errors.purpose}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Select id="circle-category" label="Development category" value={form.category} onChange={set("category")} error={errors.category}>
              <option value="">Choose a category</option>
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </Select>
            <Select id="circle-based_on" label="Based on" value={form.based_on} onChange={set("based_on")}>
              <option value="interest">A shared interest</option>
              <option value="journey">A specific journey</option>
            </Select>
          </div>
          {form.based_on === "journey" && (
            <Input
              id="circle-topic"
              label="Journey topic"
              value={form.topic}
              onChange={set("topic")}
              maxLength={80}
              hint="For example, Becoming a Frontend Developer."
              error={errors.topic}
            />
          )}
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 p-0 text-sm font-medium text-navy">Cover</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(CIRCLE_COLOURS).map(([key, c]) => (
                <label key={key} className="cursor-pointer">
                  <input type="radio" name="colour" value={key} checked={form.colour === key} onChange={set("colour")} className="peer sr-only" />
                  <span
                    className={`block h-[30px] w-11 rounded-[10px] border-2 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-navy ${c.cover} ${
                      form.colour === key ? "border-navy" : "border-transparent"
                    }`}
                  />
                  <span className="sr-only">{c.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </Section>

        <Section title="Rules and expectations">
          <Textarea
            id="circle-rules"
            label="Rules"
            rows={4}
            value={form.rules}
            onChange={set("rules")}
            maxLength={1500}
            hint="One rule per line. Members see them on the circle page."
          />
          <Checkbox checked={form.rules_required} onChange={set("rules_required")} disabled={!form.rules.trim()}>
            Members must agree to the rules when joining
          </Checkbox>
        </Section>

        <Section title="Who can join">
          <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
            <legend className="sr-only">Who can join</legend>
            <Radio
              name="visibility"
              value="public"
              checked={form.visibility === "public"}
              onChange={set("visibility")}
              label="Public"
              description="Anyone can find and join. Posts are visible to members."
            />
            <Radio
              name="visibility"
              value="private"
              checked={form.visibility === "private"}
              onChange={set("visibility")}
              label="Private"
              description="People request to join. Only approved members see anything inside."
            />
          </fieldset>
          {form.visibility === "private" && (
            <Input
              id="circle-join_question"
              label="Question for people asking to join (optional)"
              value={form.join_question}
              onChange={set("join_question")}
              maxLength={200}
              hint="For example, What are you working on right now?"
            />
          )}
          <Checkbox checked={form.weekly_checkins} onChange={set("weekly_checkins")}>
            Hold weekly check-ins on Saturdays
          </Checkbox>
        </Section>

        {!editing && (
          <Section title="Moderators" aside="You'll be the owner">
            <div className="flex items-center gap-3">
              <Avatar name={user?.name} photoId={user?.photo_id} size="sm" tone="forest" />
              <span className="flex-1 text-sm text-navy">{user?.name}</span>
              <span className="rounded-lg bg-sand px-2 py-0.5 text-[11px] font-semibold text-ink-2">Owner</span>
            </div>
          </Section>
        )}

        <div className="flex flex-col-reverse items-stretch gap-2 md:flex-row md:items-center md:justify-end">
          {editing && circle.role === "owner" && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} className="!text-danger md:mr-auto">
              Delete circle
            </Button>
          )}
          <Button to={back} variant="ghost" size="sm">
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Create circle"}
          </Button>
        </div>
      </form>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        size="sm"
        title="Delete this circle?"
        description="Its discussions, check-ins and replies are deleted for everyone, and members are removed. This can't be undone."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={remove} disabled={deleting}>
              {deleting ? "Deleting…" : "Delete circle"}
            </Button>
          </div>
        }
      />
    </>
  );
}
