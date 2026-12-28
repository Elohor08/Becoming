import { Link } from "react-router-dom";

/** "This week" from Main.html: the last seven days, ending today. */

const STATE_STYLE = {
  done: "bg-coral text-white",
  today: "bg-navy text-cream",
  missed: "border-2 border-line bg-white text-[#8E8A96]",
  before: "border-2 border-dashed border-divider bg-transparent text-[#C9C8C4]",
};

const STATE_WORDS = {
  done: "showed up",
  today: "today",
  missed: "missed",
  before: "before you joined",
};

export default function WeekCard({ week }) {
  return (
    <section aria-labelledby="week-title" className="flex flex-col gap-3.5 rounded-[24px] bg-white p-[22px]">
      <div className="flex items-baseline justify-between">
        <h2 id="week-title" className="m-0 font-display text-xl font-extrabold text-navy">
          This week
        </h2>
        <span className="text-meta text-ink-3">{week.count} of 7 days</span>
      </div>
      <ol className="m-0 flex list-none justify-between p-0">
        {week.days.map((day) => {
          const state = day.state === "today" && day.showed_up ? "today" : day.state;
          return (
            <li key={day.date} className="flex flex-col items-center gap-1.5">
              <span className="text-xs font-bold text-ink-3" aria-hidden="true">
                {day.weekday[0]}
              </span>
              <span
                className={`flex h-[38px] w-[38px] items-center justify-center rounded-full text-meta font-bold ${STATE_STYLE[state]}`}
              >
                <span aria-hidden="true">{day.day}</span>
                <span className="sr-only">
                  {day.weekday} {day.day}: {day.state === "today" ? (day.showed_up ? "today, showed up" : "today") : STATE_WORDS[state]}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="m-0 text-meta text-ink-3">
        {week.note}{" "}
        {week.show_count !== false && (
          <Link to="/showing-up" className="font-bold text-coral underline-offset-2 hover:underline">
            {week.month_days} {week.month_days === 1 ? "day" : "days"} in {week.month_name}
          </Link>
        )}
      </p>
    </section>
  );
}
