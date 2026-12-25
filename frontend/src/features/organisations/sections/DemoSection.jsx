import { useState } from "react";
import { Button, Input, Select, Textarea } from "../../../components/ui";
import { DEMO_EMAIL, ORG_SIZES, ORG_TYPES } from "../content";

/**
 * "Book a demo". There's no booking backend yet, so the form opens the
 * visitor's email app with a message to DEMO_EMAIL, filled in from the form.
 */
export default function DemoSection() {
  const [form, setForm] = useState({ name: "", email: "", organisation: "", type: ORG_TYPES[0], size: ORG_SIZES[0], goal: "" });
  const [errors, setErrors] = useState({});
  const [opened, setOpened] = useState(false);
  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  function handleSubmit(event) {
    event.preventDefault();
    const next = {};
    if (form.name.trim().length < 2) next.name = "Please enter your name.";
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = "Enter an email like you@organisation.org.";
    if (form.organisation.trim().length < 2) next.organisation = "Please enter your organisation.";
    setErrors(next);
    const firstInvalid = ["name", "email", "organisation"].find((field) => next[field]);
    if (firstInvalid) {
      document.getElementById(`demo-${firstInvalid}`)?.focus();
      return;
    }

    const subject = `Demo request: ${form.organisation.trim()}`;
    const body = [
      `Name: ${form.name.trim()}`,
      `Work email: ${form.email.trim()}`,
      `Organisation: ${form.organisation.trim()}`,
      `Type: ${form.type}`,
      `People in the programme: ${form.size}`,
      form.goal.trim() ? `What we want them to become: ${form.goal.trim()}` : null,
    ]
      .filter(Boolean)
      .join("\n");
    window.location.href = `mailto:${DEMO_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setOpened(true);
  }

  return (
    <section id="demo" aria-labelledby="demo-title" className="scroll-mt-16 bg-navy text-white">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-5 py-12 md:flex-row md:flex-wrap md:items-start md:gap-14 md:px-8 md:py-28">
        <div className="flex flex-col gap-[18px] md:flex-[1_1_400px]">
          <h2
            id="demo-title"
            className="m-0 text-[34px] font-bold leading-[1.08] tracking-[-0.03em] md:text-[48px] md:leading-[1.05] md:tracking-[-0.035em]"
          >
            See Becoming with your programme.
          </h2>
          <p className="m-0 hidden text-lg leading-[1.6] text-[#D8D7D3] md:block">
            We'll set up a sample journey from your curriculum and walk you through the cohort dashboard.
          </p>
        </div>
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-3 rounded-[14px] bg-white p-[18px] text-navy md:flex-[1_1_420px] md:gap-3.5 md:rounded-2xl md:p-7"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Input id="demo-name" label="Your name" placeholder="Full name" autoComplete="name" value={form.name} onChange={set("name")} error={errors.name} />
            <Input
              id="demo-email"
              label="Work email"
              type="email"
              placeholder="you@organisation.org"
              autoComplete="email"
              value={form.email}
              onChange={set("email")}
              error={errors.email}
            />
          </div>
          <Input
            id="demo-organisation"
            label="Organisation"
            placeholder="Organisation name"
            autoComplete="organization"
            value={form.organisation}
            onChange={set("organisation")}
            error={errors.organisation}
          />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Select id="demo-type" label="Type" value={form.type} onChange={set("type")}>
              {ORG_TYPES.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </Select>
            <Select id="demo-size" label="People in your programme" value={form.size} onChange={set("size")} className="hidden md:flex">
              {ORG_SIZES.map((size) => (
                <option key={size}>{size}</option>
              ))}
            </Select>
          </div>
          <Textarea
            id="demo-goal"
            label="What do you want them to become? (optional)"
            rows={2}
            placeholder="e.g. job-ready junior developers within 6 months"
            value={form.goal}
            onChange={set("goal")}
            className="hidden md:flex"
          />
          <Button type="submit" variant="primary" fullWidth className="!h-12 !font-semibold">
            Book a demo
          </Button>
          <span className="text-xs text-ink-3" aria-live="polite">
            {opened
              ? `Your email app should open with the details filled in. If it doesn't, email us at ${DEMO_EMAIL}.`
              : "This opens your email app with the details filled in. We'll reply within two working days."}
          </span>
        </form>
      </div>
    </section>
  );
}
