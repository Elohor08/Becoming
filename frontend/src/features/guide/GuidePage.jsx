import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bell, CalendarCheck, Compass, Download, ImageIcon, Lightbulb, Route, Sun, Users } from "lucide-react";
import PhoneBackBar from "../../components/layout/PhoneBackBar";
import CompanionIcon from "../../components/brand/CompanionIcon";

/**
 * "How to use Becoming" (Step 53). No screen was designed for it, so it's a
 * plain reading page in the app's colours: a contents list, then one short
 * section per part of the app with buttons that go there.
 */
const SECTIONS = [
  {
    id: "start",
    icon: Compass,
    title: "The idea",
    text: [
      "Becoming helps you turn who you want to become into small steps you take every day.",
      "You start with a journey, break it into goals and milestones, then build habits that carry you there. Today shows what to do now, and the rest of the app keeps track of how far you've come.",
    ],
    links: [["/journeys/new", "Start a journey"]],
  },
  {
    id: "journeys",
    icon: Route,
    title: "Journeys, goals and milestones",
    text: ["A journey is who you're becoming, like \u201cBecome a frontend developer\u201d or \u201cGet fit\u201d."],
    points: [
      "Goals are the big things that make the journey happen. They show as stops on your journey picture.",
      "Milestones are the smaller steps inside a goal. Tick them off as you reach them, or tap the pencil to change one.",
      "Tasks are one-off things to do, with a due date. Habits are things you repeat.",
    ],
    links: [["/journeys", "Open Journeys"]],
  },
  {
    id: "today",
    icon: Sun,
    title: "Today",
    text: ["Today is your home. It lists the habits and tasks due today, so you only see what matters now."],
    points: [
      "Tap a step to tick it off. Tap again to undo.",
      "No signal? Ticks are kept on your phone and sent when you're back online.",
      "Cards here also bring your weekly plan, 30 Days of Becoming, Becoming AI and nudges from your partners.",
    ],
    links: [["/home", "Go to Today"]],
  },
  {
    id: "habits",
    icon: CalendarCheck,
    title: "Habits and reminders",
    points: [
      "Tap Create, then Habit. Choose the days it repeats, and link it to a journey if you like.",
      "Pick \u201cRemind me at a time\u201d and set any time, early morning or late at night. Your own reminder goes off even during quiet hours.",
      "Habits shows your week and your month at a glance, with your streak for each habit.",
    ],
    links: [["/habits", "Open Habits"]],
  },
  {
    id: "ai",
    icon: CompanionIcon,
    title: "Becoming AI",
    text: ["Becoming AI is an optional helper. It only sees what you choose to share, and it never changes anything on its own: you accept or reject each suggestion."],
    points: [
      "On a goal, tap \u201cBuild my system\u201d. It suggests daily habits with reminder times, next steps, dates for your milestones and a plan for days you miss.",
      "The companion page is where you talk things through, plan your week or reflect.",
      "You can turn it off or change what it can see at any time.",
    ],
    links: [["/companion", "Open Becoming AI"]],
  },
  {
    id: "plan",
    icon: Lightbulb,
    title: "Plan your year",
    points: [
      "Pick 2 or 3 journeys for the year and give their milestones a quarter.",
      "Each week, answer one question to plan the week ahead.",
      "30 Days of Becoming is a guided month with one small step each day.",
    ],
    links: [["/plan", "Plan your year"], ["/thirty-days", "30 Days of Becoming"]],
  },
  {
    id: "vision",
    icon: ImageIcon,
    title: "Vision board",
    text: ["Pin pictures and words of the life you're working towards, then look back at your board from time to time to see what's come true."],
    links: [["/vision", "Open Vision"]],
  },
  {
    id: "community",
    icon: Users,
    title: "Community and messages",
    points: [
      "Share progress, lessons or questions in Community. Join circles and challenges with people on similar journeys.",
      "Add an accountability partner. You can nudge each other and check in.",
      "Send messages from Messages. People you're not connected with get your message as a request, and you can accept, decline or block requests sent to you. You can block or report anyone who makes you uncomfortable.",
    ],
    links: [["/community", "Open Community"], ["/guidelines", "Community guidelines"]],
  },
  {
    id: "progress",
    icon: Download,
    title: "Your progress and your data",
    points: [
      "Showing up, Timeline and My Becoming show how far you've come.",
      "Settings \u2192 Your data has a printable report you can save as a PDF, a spreadsheet for Excel, and a copy of everything.",
    ],
    links: [["/timeline", "Open Timeline"], ["/settings/report", "Printable report"]],
  },
  {
    id: "settings",
    icon: Bell,
    title: "Notifications and settings",
    points: [
      "Choose which emails and phone notifications you get, and set quiet hours so nudges wait until morning.",
      "Decide whether your profile is public or private, and whether each journey is public or only for you.",
      "Install Becoming on your phone from your browser's menu (\u201cAdd to Home screen\u201d) so it opens like an app.",
    ],
    links: [["/settings/notifications", "Notifications"], ["/settings", "Settings"]],
  },
];

function Section({ section }) {
  const Icon = section.icon;
  return (
    <section id={section.id} aria-labelledby={`${section.id}-title`} className="flex scroll-mt-20 flex-col gap-3 rounded-card border border-edge bg-white p-5 md:p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-row bg-sand text-coral">
          <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <h2 id={`${section.id}-title`} className="m-0 font-display text-[20px] font-bold leading-tight tracking-[-0.01em] text-navy md:text-[22px]">
          {section.title}
        </h2>
      </div>
      {section.text?.map((line) => (
        <p key={line} className="m-0 text-[15px] leading-relaxed text-ink-2">
          {line}
        </p>
      ))}
      {section.points && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {section.points.map((point) => (
            <li key={point} className="flex gap-2.5 text-[15px] leading-relaxed text-ink-2">
              <span className="mt-[9px] h-1.5 w-1.5 flex-none rounded-full bg-coral" aria-hidden="true" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
        {section.links.map(([to, label]) => (
          <Link key={to} to={to} className="inline-flex items-center gap-1.5 text-sm font-semibold text-coral no-underline hover:underline">
            {label}
            <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function GuidePage() {
  useEffect(() => {
    document.title = "How to use Becoming · Becoming";
    if (!window.location.hash) window.scrollTo(0, 0);
    return () => {
      document.title = "Becoming";
    };
  }, []);

  return (
    <>
      <PhoneBackBar title="How to use Becoming" fallback="/profile" />
      <div className="mx-auto flex max-w-[1040px] flex-col gap-5 px-4 pb-12 pt-4 md:px-6 md:pt-8">
        <header className="flex flex-col gap-2">
          <h1 className="m-0 hidden font-display text-[36px] font-extrabold leading-tight tracking-[-0.02em] text-navy md:block">How to use Becoming</h1>
          <p className="m-0 max-w-[620px] text-[15px] leading-relaxed text-ink-2">
            A short tour of everything in the app, in the order most people use it. Each part has a button that takes you straight there.
          </p>
        </header>
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:gap-7">
          <nav aria-label="Contents" className="rounded-card border border-edge bg-white p-4 md:sticky md:top-24 md:w-[240px] md:flex-none">
            <h2 className="m-0 pb-2 text-xs font-bold uppercase tracking-[0.06em] text-ink-3">Contents</h2>
            <ol className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-1 p-0 md:grid-cols-1">
              {SECTIONS.map((section, index) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="flex gap-2 rounded-row py-1 text-sm text-navy no-underline hover:text-coral md:px-2 md:hover:bg-hover">
                    <span className="w-4 flex-none text-ink-3">{index + 1}</span>
                    <span>{section.title}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            {SECTIONS.map((section) => (
              <Section key={section.id} section={section} />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
