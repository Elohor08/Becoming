import { useEffect, useState } from "react";
import { Button, Dialog, Input, SegmentedControl, Select } from "../../components/ui";
import { CATEGORIES } from "../../lib/categories";
import { localToday } from "../../lib/dates";
import { createHabit, updateHabit } from "./habitService";
import { ordinal } from "./habitLook";

/**
 * design/screens/06-habits-tasks-journal/CreateHabit.html (dialog) and CreateHabitM.html (sheet).
 * Pass `habit` to edit an existing one.
 */

const FREQUENCIES = [
  { value: "daily", label: "Daily" },
  { value: "days", label: "Specific days" },
  { value: "weekly", label: "Weekly" },
  { value: "interval", label: "Custom" },
  { value: "monthly", label: "Monthly" },
];

/** Step 59: once, twice or three times a month on any days, or on one date. */
const MONTHLY = [
  { value: "any-1", label: "Once a month, any day" },
  { value: "any-2", label: "2 times a month, any days" },
  { value: "any-3", label: "3 times a month, any days" },
  { value: "date", label: "On a set date each month" },
];


const utc = (iso) => Date.UTC(...iso.split("-").map((n, i) => Number(n) - (i === 1 ? 1 : 0)));
const isoOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso, n) => isoOf(utc(iso) + n * 86400000);
const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 86400000);
const shortDay = (iso) => new Date(utc(iso)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const EVERY = Array.from({ length: 29 }, (_, i) => i + 2);

/** The next due day of an "every N days" habit, counted from its start. */
function nextDue(start, every, today) {
  if (!start) return null;
  const day = (iso) => Date.UTC(...iso.split("-").map((n, i) => Number(n) - (i === 1 ? 1 : 0)));
  const from = day(start);
  const now = day(today);
  let next = from;
  if (now > from) {
    const gap = Math.round((now - from) / 86400000) % every;
    next = now + (gap ? every - gap : 0) * 86400000;
  }
  if (next === now) return "today";
  return new Date(next).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

const DAYS = [
  { short: "M", name: "Monday", plural: "Mon" },
  { short: "T", name: "Tuesday", plural: "Tue" },
  { short: "W", name: "Wednesday", plural: "Wed" },
  { short: "T", name: "Thursday", plural: "Thu" },
  { short: "F", name: "Friday", plural: "Fri" },
  { short: "S", name: "Saturday", plural: "Sat" },
  { short: "S", name: "Sunday", plural: "Sun" },
];

/** A reminder can be any time of day (Step 49); this is where a new one starts. */
const FIRST_REMINDER = "08:00";

function daysSummary(days) {
  if (days.length === 0) return "Pick the days you'll do it.";
  const names = days.map((day) => DAYS[day].plural);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${list}. Days you don't pick are never counted as missed.`;
}

const EMPTY = {
  title: "",
  description: "",
  category: "",
  journey_id: "",
  frequency: "daily",
  days: [],
  times_per_week: 3,
  every_days: 2,
  reminder: "",
  start_date: "",
  monthly: "any-1",
  month_day: 1,
  // How long (Step 59): "none", "days" (a number of days) or "until" (a last day).
  duration: "none",
  duration_days: 30,
  end_date: "",
};

/** The last day the habit runs, or null for no end. */
function endDate(form) {
  const start = form.start_date || localToday();
  if (form.duration === "days") {
    const count = Number(form.duration_days);
    return count >= 1 ? addDays(start, Math.min(count, 3650) - 1) : null;
  }
  if (form.duration === "until") return form.end_date || null;
  return null;
}

function runsNote(form) {
  const start = form.start_date || localToday();
  const end = endDate(form);
  const count = daysBetween(start, end) + 1;
  return `Runs ${count} ${count === 1 ? "day" : "days"}: ${shortDay(start)} to ${shortDay(end)}. After that it leaves Today; your ticks still count.`;
}

export default function CreateHabitDialog({ open, onClose, onCreated, journeys = [], habit = null }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(
        habit
          ? {
              ...EMPTY,
              ...habit,
              description: habit.description ?? "",
              category: habit.category ?? "",
              journey_id: habit.journey_id ?? "",
              times_per_week: habit.times_per_week ?? 3,
              every_days: habit.every_days ?? 2,
              reminder: habit.reminder ?? "",
              start_date: habit.start_date ?? "",
              monthly: habit.monthly_mode === "date" ? "date" : `any-${habit.times_per_month ?? 1}`,
              month_day: habit.month_day ?? 1,
              duration: habit.end_date ? "until" : "none",
              end_date: habit.end_date ?? "",
            }
          : { ...EMPTY, start_date: localToday(), month_day: Number(localToday().slice(8)) }
      );
      setErrors({});
    }
  }, [open, habit]);

  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  function chooseJourney(event) {
    const journeyId = event.target.value;
    const journey = journeys.find((item) => item.id === journeyId);
    // A habit for a journey usually shares its category.
    setForm((current) => ({ ...current, journey_id: journeyId, category: current.category || journey?.category || "" }));
  }

  function toggleDay(day) {
    setErrors((current) => ({ ...current, days: undefined }));
    setForm((current) => ({
      ...current,
      days: current.days.includes(day) ? current.days.filter((d) => d !== day) : [...current.days, day].sort(),
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const next = {};
    if (form.title.trim().length < 2) next.title = "Give your habit a name.";
    if (form.frequency === "days" && form.days.length === 0) next.days = "Pick at least one day.";
    const end = endDate(form);
    if (form.duration === "days" && !(Number(form.duration_days) >= 1 && Number(form.duration_days) <= 3650)) next.end = "Choose 1 to 3650 days.";
    if (form.duration === "until" && !form.end_date) next.end = "Pick the last day.";
    if (end && end < (form.start_date || localToday())) next.end = "The last day can't be before the start.";
    setErrors(next);
    if (next.title) {
      document.getElementById("habit-title")?.focus();
      return;
    }
    if (next.days || next.end) return;

    setSaving(true);
    try {
      const fields = {
        title: form.title,
        description: form.description || null,
        category: form.category || null,
        journey_id: form.journey_id || null,
        frequency: form.frequency,
        days: form.days,
        times_per_week: form.frequency === "weekly" ? Number(form.times_per_week) : null,
        every_days: form.frequency === "interval" ? Number(form.every_days) : null,
        monthly_mode: form.frequency === "monthly" ? (form.monthly === "date" ? "date" : "any") : null,
        times_per_month: form.frequency === "monthly" && form.monthly !== "date" ? Number(form.monthly.slice(4)) : null,
        month_day: form.frequency === "monthly" && form.monthly === "date" ? Number(form.month_day) : null,
        reminder: form.reminder || null,
        start_date: form.start_date || null,
        end_date: end,
      };
      const saved = habit ? await updateHabit(habit.id, fields) : await createHabit(fields);
      onCreated?.(saved);
    } catch (error) {
      setErrors({ form: error.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={habit ? "Edit habit" : "New habit"}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} className="!h-11 flex-1 md:!h-10 md:flex-none">
            Cancel
          </Button>
          <Button type="submit" form="create-habit" size="sm" disabled={saving} className="!h-11 flex-[2] md:!h-10 md:flex-none">
            {saving ? "Saving…" : habit ? "Save habit" : "Create habit"}
          </Button>
        </>
      }
    >
      <form id="create-habit" onSubmit={handleSubmit} noValidate className="flex flex-col gap-3 pt-2 md:gap-3.5">
        {errors.form && (
          <p role="alert" className="m-0 rounded-field bg-[#FDECEA] px-3 py-2 text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Input id="habit-title" label="Habit" placeholder="e.g. Study React for 45 minutes" value={form.title} onChange={set("title")} error={errors.title} maxLength={80} />
        <Input
          id="habit-description"
          label="Description (optional)"
          value={form.description}
          onChange={set("description")}
          maxLength={280}
        />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Select id="habit-category" label="Category" value={form.category} onChange={set("category")}>
            <option value="">None</option>
            {CATEGORIES.map((category) => (
              <option key={category.key} value={category.key}>
                {category.label}
              </option>
            ))}
          </Select>
          <Select id="habit-journey" label="Journey" value={form.journey_id} onChange={chooseJourney}>
            <option value="">None</option>
            {journeys.map((journey) => (
              <option key={journey.id} value={journey.id}>
                {journey.title}
              </option>
            ))}
          </Select>
        </div>

        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="pb-2 text-[13px] font-medium text-navy">How often?</legend>
          <SegmentedControl
            label="How often"
            options={FREQUENCIES}
            value={form.frequency}
            onChange={(frequency) => setForm((current) => ({ ...current, frequency }))}
            className="max-w-full flex-wrap self-start"
          />
          {form.frequency === "days" && (
            <>
              <div role="group" aria-label="Days" className="mt-1.5 flex gap-1 md:gap-1.5">
                {DAYS.map((day, index) => {
                  const on = form.days.includes(index);
                  return (
                    <button
                      key={day.name}
                      type="button"
                      aria-pressed={on}
                      aria-label={day.name}
                      onClick={() => toggleDay(index)}
                      className={`h-11 flex-1 rounded-full border text-[13px] font-semibold transition-colors md:h-10 md:w-10 md:flex-none ${
                        on ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:bg-hover"
                      }`}
                    >
                      {day.short}
                    </button>
                  );
                })}
              </div>
              <span className={`text-xs ${errors.days ? "font-medium text-danger" : "text-ink-3"}`} role={errors.days ? "alert" : undefined}>
                {errors.days ?? daysSummary(form.days)}
              </span>
            </>
          )}
          {form.frequency === "weekly" && (
            <Select id="habit-times" label="Times a week" value={form.times_per_week} onChange={set("times_per_week")} className="mt-1.5 md:max-w-[50%]">
              {[1, 2, 3, 4, 5, 6].map((count) => (
                <option key={count} value={count}>
                  {count === 1 ? "Once a week" : `${count} times a week`}
                </option>
              ))}
            </Select>
          )}
          {form.frequency === "interval" && (
            <>
              <Select id="habit-every" label="Repeat" value={form.every_days} onChange={set("every_days")} className="mt-1.5 md:max-w-[50%]">
                {EVERY.map((count) => (
                  <option key={count} value={count}>
                    {count === 7 ? "Every 7 days (weekly on the start day)" : `Every ${count} days`}
                  </option>
                ))}
              </Select>
              <span className="text-xs text-ink-3">
                Counted from the start day
                {(() => {
                  const next = nextDue(form.start_date || localToday(), Number(form.every_days), localToday());
                  return next ? ` · Next: ${next}` : "";
                })()}
                . Days in between are never counted as missed.
              </span>
            </>
          )}
          {form.frequency === "monthly" && (
            <>
              <Select id="habit-monthly" label="When in the month" value={form.monthly} onChange={set("monthly")} className="mt-1.5 md:max-w-[60%]">
                {MONTHLY.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
              {form.monthly === "date" ? (
                <>
                  <Select id="habit-month-day" label="Date" value={form.month_day} onChange={set("month_day")} className="md:max-w-[60%]">
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                      <option key={day} value={day}>
                        On the {ordinal(day)}
                      </option>
                    ))}
                  </Select>
                  <span className="text-xs text-ink-3">
                    {Number(form.month_day) > 28 ? "In months without that date, it's on the last day. " : ""}Other days are never counted as missed.
                  </span>
                </>
              ) : (
                <span className="text-xs text-ink-3">It shows on Today until it's done for the month. It's only missed if the month ends without it.</span>
              )}
            </>
          )}
        </fieldset>

        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="pb-2 text-[13px] font-medium text-navy">How long?</legend>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Select id="habit-duration" label="Runs for" value={form.duration} onChange={set("duration")}>
              <option value="none">No end date</option>
              <option value="days">A number of days</option>
              <option value="until">Until a date</option>
            </Select>
            {form.duration === "days" && (
              <Input
                id="habit-duration-days"
                label="Days"
                type="number"
                inputMode="numeric"
                min={1}
                max={3650}
                value={form.duration_days}
                onChange={set("duration_days")}
              />
            )}
            {form.duration === "until" && <Input id="habit-end" label="Last day" type="date" min={form.start_date || undefined} value={form.end_date} onChange={set("end_date")} />}
          </div>
          {form.duration === "days" && (
            <div role="group" aria-label="Common lengths" className="flex flex-wrap gap-1.5">
              {[7, 21, 30, 66, 90, 365].map((count) => (
                <button
                  key={count}
                  type="button"
                  aria-pressed={Number(form.duration_days) === count}
                  onClick={() => setForm((current) => ({ ...current, duration_days: count }))}
                  className={`h-9 rounded-full border px-3 text-[13px] font-semibold ${Number(form.duration_days) === count ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:bg-hover"}`}
                >
                  {count} days
                </button>
              ))}
            </div>
          )}
          {(errors.end || endDate(form)) && (
            <span className={`text-xs ${errors.end ? "font-medium text-danger" : "text-ink-3"}`} role={errors.end ? "alert" : undefined}>
              {errors.end ?? runsNote(form)}
            </span>
          )}
        </fieldset>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Select
            id="habit-reminder"
            label="Reminder"
            value={form.reminder ? "on" : ""}
            onChange={(event) => {
              const on = Boolean(event.target.value);
              setForm((current) => ({ ...current, reminder: on ? current.reminder || FIRST_REMINDER : "" }));
            }}
          >
            <option value="">No reminder</option>
            <option value="on">Remind me at a time</option>
          </Select>
          <Input id="habit-start" label="Start" type="date" value={form.start_date} onChange={set("start_date")} />
          {form.reminder && (
            <Input
              id="habit-reminder-time"
              label="Reminder time"
              type="time"
              value={form.reminder}
              onChange={set("reminder")}
              hint="Any time, day or night. Sent on the days it's due, within about 15 minutes, even in your quiet hours."
            />
          )}
        </div>
      </form>
    </Dialog>
  );
}
