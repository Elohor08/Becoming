import { Link } from "react-router-dom";
import { MessageSquare, Search, Users } from "lucide-react";
import Landscape, { PATH_POINTS } from "../../components/brand/Landscape";
import SunLogo from "../../components/brand/SunLogo";
import Avatar from "../../components/ui/Avatar";
import PhoneFloatingBar from "../../components/layout/PhoneFloatingBar";
import { greeting, numberWord } from "../../lib/dates";

/** The sky follows the member's clock: sunrise in the morning, day, then dusk. */
function sceneFor(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return "sunrise";
  if (hour < 17) return "day";
  return "dusk";
}

/** Stops on the path fill in as today's steps get done. */
function stopsFor(done, total) {
  const filled = total ? Math.round((done / total) * PATH_POINTS.length) : 0;
  return PATH_POINTS.map((point, index) => ({
    ...point,
    state: index < filled ? "done" : index === filled ? "current" : "next",
  }));
}

function progressLine(done, total) {
  if (total === 0) return "Add a habit or a task to shape your day.";
  if (done === 0) return "Your first step is waiting.";
  if (done === total) return "Every step done today. Well walked.";
  return `${numberWord(done)} ${done === 1 ? "step" : "steps"} done already today.`;
}

export default function TodayHero({ name, photoId, dateLabel, statement, done = 0, total = 0 }) {
  const firstName = (name || "").split(" ")[0];
  const title = `${greeting()}${firstName ? `, ${firstName}` : ""}.`;
  const scene = sceneFor();
  const stops = stopsFor(done, total);

  return (
    <section aria-labelledby="today-title" className="relative overflow-hidden md:rounded-hero">
      <Landscape variant={scene} path stops={stops} className="h-[250px] md:h-[300px]" />

      {/* Phone header sits on the sky (Mobile.html). */}
      <PhoneFloatingBar>
        <SunLogo to="/home" markSize={26} textClassName="text-lg" />
        <div className="flex gap-2">
          <Link
            to="/search"
            aria-label="Search"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/85 text-navy"
          >
            <Search size={16} strokeWidth={1.7} aria-hidden="true" />
          </Link>
          <Link
            to="/community"
            aria-label="Community"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/85 text-navy"
          >
            <Users size={16} strokeWidth={1.7} aria-hidden="true" />
          </Link>
          <Link
            to="/messages"
            aria-label="Messages"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/85 text-navy"
          >
            <MessageSquare size={16} strokeWidth={1.7} aria-hidden="true" />
          </Link>
          <Link
            to="/profile"
            aria-label="Your profile"
            className="flex h-10 w-10 items-center justify-center rounded-full no-underline"
          >
            <Avatar name={name || ""} photoId={photoId} />
          </Link>
        </div>
      </PhoneFloatingBar>

      <div className="absolute left-5 right-5 top-[76px] flex max-w-[560px] flex-col md:left-9 md:right-auto md:top-8 md:gap-2.5">
        <span className="text-meta font-bold text-navy/75 md:text-sm">{dateLabel}</span>
        <h1
          id="today-title"
          className="m-0 mt-1 text-[36px] font-extrabold leading-none tracking-[-0.03em] text-navy md:mt-0 md:text-[52px] md:tracking-[-0.035em]"
        >
          {title}
        </h1>
        <p className="m-0 hidden text-[17px] text-navy/85 md:block">
          {statement ? `${statement.replace(/\s*$/, "")}${/[.!?]$/.test(statement.trim()) ? "" : "."} ` : ""}
          {progressLine(done, total)}
        </p>
      </div>
    </section>
  );
}
