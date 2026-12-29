import { useEffect, useState } from "react";
import { Button, Checkbox, Dialog, Input, SegmentedControl, Textarea, useToast } from "../../../components/ui";
import { createEvent, getManageMembers, updateEvent } from "../../safety/safetyService";
import { useAccount } from "../../auth/AccountContext";

const pad = (v) => String(v).padStart(2, "0");
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function blank() {
  const start = new Date();
  start.setDate(start.getDate() + 7);
  start.setHours(19, 0, 0, 0);
  return { title: "", description: "", mode: "online", date: dayOf(start), start: "19:00", end: "20:30", place: "", link: "", spots: "", question: "", hosts: [] };
}

function fromEvent(ev) {
  const start = new Date(ev.starts_at);
  const end = ev.ends_at ? new Date(ev.ends_at) : null;
  return {
    title: ev.title,
    description: ev.description ?? "",
    mode: ev.mode,
    date: dayOf(start),
    start: timeOf(start),
    end: end ? timeOf(end) : "",
    place: ev.place ?? "",
    link: ev.link ?? "",
    spots: ev.spots ?? "",
    question: ev.question ?? "",
    hosts: ev.host_ids ?? [],
  };
}

/** Plan or change an event (CommActivities.html: "Event"). */
export default function EventDialog({ circleId, event = null, open, onClose, onSaved }) {
  const toast = useToast();
  const { user } = useAccount();
  const [form, setForm] = useState(blank);
  const [staff, setStaff] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    // A new event is hosted by whoever plans it, unless they change that.
    setForm(event ? fromEvent(event) : { ...blank(), hosts: user?.id ? [user.id] : [] });
    setError(null);
    getManageMembers(circleId)
      .then((data) => setStaff(data.members.filter((m) => m.role !== "member")))
      .catch(() => setStaff([]));
  }, [open, event, circleId, user?.id]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));
  const toggleHost = (id) => setForm((f) => ({ ...f, hosts: f.hosts.includes(id) ? f.hosts.filter((h) => h !== id) : [...f.hosts, id].slice(0, 4) }));

  async function save(e) {
    e.preventDefault();
    setError(null);
    const starts = new Date(`${form.date}T${form.start}`);
    let ends = form.end ? new Date(`${form.date}T${form.end}`) : null;
    if (ends && ends <= starts) ends = new Date(ends.getTime() + 86400000); // Ends after midnight.
    const body = {
      title: form.title,
      description: form.description || null,
      mode: form.mode,
      starts_at: starts.toISOString(),
      ends_at: ends ? ends.toISOString() : null,
      place: form.place || null,
      link: form.mode === "online" ? form.link || null : null,
      spots: form.spots ? Number(form.spots) : null,
      question: form.question || null,
      hosts: form.hosts,
    };
    setBusy(true);
    try {
      const saved = event ? await updateEvent(circleId, event.id, body) : await createEvent(circleId, body);
      toast.show(event ? "Event updated." : "Event planned. Members have been told about it.");
      onSaved(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={event ? "Edit event" : "Plan an event"}
      description="Online or in person. Members register on the circle page and get a reminder the day before and an hour before."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="event-form" disabled={busy}>
            {busy ? "Saving…" : event ? "Save changes" : "Plan event"}
          </Button>
        </>
      }
    >
      <form id="event-form" onSubmit={save} className="flex flex-col gap-4">
        <Input label="Name" value={form.title} onChange={set("title")} required minLength={3} maxLength={80} placeholder="Portfolio review night" />
        <Textarea label="What happens" value={form.description} onChange={set("description")} rows={3} maxLength={600} placeholder="Bring one project. We'll give kind, specific feedback." />
        <SegmentedControl
          label="Where"
          value={form.mode}
          onChange={set("mode")}
          options={[
            { value: "online", label: "Online" },
            { value: "in_person", label: "In person" },
          ]}
          className="w-fit"
        />
        <div className="grid grid-cols-3 gap-3">
          <Input label="Day" type="date" value={form.date} onChange={set("date")} required />
          <Input label="Starts" type="time" value={form.start} onChange={set("start")} required />
          <Input label="Ends" type="time" value={form.end} onChange={set("end")} />
        </div>
        {form.mode === "online" ? (
          <div className="grid gap-3 md:grid-cols-2">
            <Input label="Joining link" value={form.link} onChange={set("link")} placeholder="meet.google.com/…" hint="Only people who register see it." maxLength={300} />
            <Input label="Platform" value={form.place} onChange={set("place")} placeholder="Google Meet" maxLength={200} />
          </div>
        ) : (
          <Input label="Address" value={form.place} onChange={set("place")} required maxLength={200} placeholder="Yaba hub, 12 Herbert Macaulay Way" />
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <Input label="Spots" type="number" min={1} max={5000} value={form.spots} onChange={set("spots")} hint="Leave empty for no limit." />
          <Input label="Question when registering (optional)" value={form.question} onChange={set("question")} maxLength={120} placeholder="Will you bring a portfolio?" hint="People answer yes or no." />
        </div>
        {staff.length > 0 && (
          <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
            <legend className="mb-1 p-0 text-[13px] font-medium text-navy">Hosts</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              {staff.map((m) => (
                <Checkbox key={m.person.id} checked={form.hosts.includes(m.person.id)} onChange={() => toggleHost(m.person.id)}>
                  {m.person.name}
                </Checkbox>
              ))}
            </div>
          </fieldset>
        )}
        {error && (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
