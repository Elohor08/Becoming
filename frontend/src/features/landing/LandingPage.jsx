import { Link } from "react-router-dom";
import { useState } from "react";

import {
  ArrowDownRight,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Menu,
  Target,
  TrendingUp,
  X,
} from "lucide-react";

const habits = [
  "Bible Study",
  "Prayer",
  "Meditation",
  "Gratitude",
  "Journaling",
  "Reflection",
  "Reading",
  "Study",
  "Eat Healthy",
];

const weeks = [
  { label: "WEEK 1", color: "pink", days: [1, 2, 3, 4, 5, 6, 7] },
  { label: "WEEK 2", color: "peach", days: [8, 9, 10, 11, 12, 13, 14] },
  { label: "WEEK 3", color: "orange", days: [15, 16, 17, 18, 19, 20, 21] },
  { label: "WEEK 4", color: "blue", days: [22, 23, 24, 25, 26, 27, 28] },
  { label: "WEEK 5", color: "green", days: [29, 30, 31] },
];

const features = [
  {
    icon: Target,
    title: "Your habits, your way",
    description:
      "Create a personal habit sheet that reflects the person you want to become. Build routines around what matters to you.",
  },
  {
    icon: TrendingUp,
    title: "See your progress",
    description:
      "Track your habits across the month. Discover your patterns and see how small actions add up over time.",
  },
  {
    icon: CalendarDays,
    title: "Build consistency",
    description:
      "Focus on showing up rather than being perfect. Create routines that help you keep moving forward.",
  },
  {
    icon: BookOpen,
    title: "Reflect and grow",
    description:
      "Make space to reflect on your days, recognise what you have learned, and choose how to move forward.",
  },
];

function HabitSheet() {
  const [completed, setCompleted] = useState(() => new Set([ "0-2", "1-3", "2-6", "3-1", "4-8", "5-11", "6-15", "7-18", "8-23" ]));
  const days = weeks.flatMap((week) =>
    week.days.map((day) => ({ day, color: week.color }))
  );

  const toggle = (key) => {
    setCompleted((current) => {
      const next = new Set(current);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const total = habits.length * days.length;
  const percentage = Math.round((completed.size / total) * 100);

  return (
    <div className="relative mx-auto w-full max-w-[760px]">
      <div className="laptop-frame rounded-t-[22px] border-[7px] border-[#171715] bg-[#171715] p-2 shadow-2xl">
        <div className="overflow-hidden rounded-t-[12px] bg-[#fffefa]">
          <div className="flex min-h-[330px]">
            <aside className="hidden w-[115px] shrink-0 border-r border-stone-200 bg-[#fbfaf6] p-3 sm:block">
              <p className="mb-5 font-display text-sm font-semibold">Becoming</p>
              <div className="space-y-3 text-[9px] text-stone-500">
                <p>⌂ &nbsp; Dashboard</p>
                <p className="rounded bg-stone-200/70 px-1.5 py-1 font-semibold text-stone-800">☷ &nbsp; My Habits</p>
                <p>↗ &nbsp; Progress</p>
                <p>▤ &nbsp; Reflection</p>
                <p>⚙ &nbsp; Settings</p>
              </div>
            </aside>

            <div className="min-w-0 flex-1 p-3 sm:p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold sm:text-xs">
                  <ChevronLeft size={13} />
                  January 2026
                  <ChevronRight size={13} />
                </div>
                <span className="rounded border border-stone-200 px-2 py-1 text-[8px] text-stone-500">Today</span>
              </div>

              <div className="mb-3 flex flex-wrap items-start justify-between gap-2 rounded-md bg-gradient-to-r from-[#f8d6d9] to-[#f7e6c8] p-2.5">
                <div>
                  <p className="text-[9px] font-bold sm:text-[10px]">January — Newness &amp; Preparation</p>
                  <p className="mt-1 text-[8px] text-stone-600">A fresh start, one small step at a time.</p>
                </div>
                <span className="hidden max-w-[145px] text-[8px] leading-relaxed text-stone-600 md:block">
                  Every small step you take today builds the person you want to become.
                </span>
              </div>

              <div className="tracker-scroll">
                <div className="tracker-grid">
                  <div className="habit-column">
                    <div className="habit-heading"># <span>Habit</span></div>
                    {habits.map((habit, index) => (
                      <div className="habit-label" key={habit}>
                        <span>{index + 1}</span><strong>{habit}</strong>
                      </div>
                    ))}
                  </div>

                  <div className="days-area">
                    <div className="week-row">
                      {weeks.map((week) => (
                        <div
                          className={`week-label ${week.color}`}
                          key={week.label}
                          style={{ gridColumn: `span ${week.days.length}` }}
                        >
                          {week.label}
                        </div>
                      ))}
                    </div>
                    <div className="date-row">
                      {days.map(({ day, color }) => (
                        <div className={`date-cell ${color}`} key={day}>
                          <span>{["S", "M", "T", "W", "T", "F", "S"][(day - 1) % 7]}</span>
                          <b>{day}</b>
                        </div>
                      ))}
                    </div>
                    {habits.map((habit, rowIndex) => (
                      <div className="habit-check-row" key={habit}>
                        {days.map(({ day, color }) => {
                          const key = `${rowIndex}-${day}`;
                          const isChecked = completed.has(key);
                          return (
                            <button
                              type="button"
                              aria-label={`${habit}, day ${day}, ${isChecked ? "completed" : "not completed"}`}
                              aria-pressed={isChecked}
                              onClick={() => toggle(key)}
                              className={`check-cell ${color} ${isChecked ? "is-checked" : ""}`}
                              key={day}
                            >
                              {isChecked && <Check size={8} strokeWidth={3} />}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>

                  <div className="progress-column">
                    <div className="progress-heading">Progress station</div>
                    <div className="progress-subhead"><span>Done</span><span>%</span></div>
                    {habits.map((habit, index) => {
                      const done = days.filter(({ day }) => completed.has(`${index}-${day}`)).length;
                      return (
                        <div className="progress-line" key={habit}>
                          <span>{done}</span>
                          <span>{Math.round((done / days.length) * 100)}%</span>
                        </div>
                      );
                    })}
                    <div className="mini-progress">
                      <div className="flex justify-between gap-1 text-[8px]"><span>Monthly progress</span><b>{percentage}%</b></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-200">
                        <div className="h-full rounded-full bg-[#7f9b83] transition-all" style={{ width: `${percentage}%` }} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-stone-200 pt-2 text-[8px] text-stone-500">
                <span>Small actions, daily consistency.</span>
                <span>{completed.size} check-ins · {percentage}% complete</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="mx-auto h-3 w-[108%] -translate-x-[3.7%] rounded-b-xl bg-gradient-to-b from-[#c8c7c2] to-[#777873] shadow-md" />
      <div className="mx-auto h-1 w-[22%] rounded-b-md bg-stone-500/50" />
      <div className="absolute -bottom-6 -left-3 hidden rounded-2xl border border-white/80 bg-white/90 px-4 py-3 shadow-soft backdrop-blur sm:block md:-left-9">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e5eee1] text-[#526d53]"><Check size={17} /></span>
          <span><b className="block text-xs">Keep showing up</b><small className="text-[10px] text-stone-500">Every check-in counts.</small></span>
        </div>
      </div>
    </div>
  );
}

function SectionLabel({ children }) {
  return <p className="mb-4 text-[10px] font-bold uppercase tracking-[0.2em] text-stone-500">{children}</p>;
}

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false);

  const goTo = (id) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const getStarted = () => {
    // Replace this with your actual sign-up route when authentication is connected.
    window.location.href = "/signup";
  };

  return (
    <div className="min-h-screen overflow-hidden bg-cream text-ink">
      <header className="relative z-20 border-b border-stone-200/70 bg-cream/95">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
          <a href="#home" className="font-display text-2xl font-bold tracking-tight sm:text-[27px]">Becoming</a>
          <div className="hidden items-center gap-9 text-xs font-medium md:flex">
            <button onClick={() => goTo("home")} className="nav-link active-link">Home</button>
            <button onClick={() => goTo("how-it-works")} className="nav-link">How It Works</button>
            <button onClick={() => goTo("about")} className="nav-link">About</button>
          </div>
          <div className="hidden items-center gap-3 md:flex">
            <Link to="/login" className="rounded-md border border-stone-400 px-4 py-2.5 text-xs font-medium transition hover:bg-white">Log In</Link>
            <Link to="/signup" className="rounded-md bg-ink px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-stone-700">Get Started</Link>
          </div>
          <button className="rounded-md border border-stone-300 p-2 md:hidden" aria-label={menuOpen ? "Close menu" : "Open menu"} onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </nav>
        {menuOpen && (
          <div className="absolute left-0 right-0 top-full border-b border-stone-200 bg-cream px-5 py-5 shadow-lg md:hidden">
            <div className="flex flex-col gap-4 text-sm">
              <button onClick={() => goTo("home")} className="text-left">Home</button>
              <button onClick={() => goTo("how-it-works")} className="text-left">How It Works</button>
              <button onClick={() => goTo("about")} className="text-left">About</button>
              <a href="/login">Log In</a>
              <Link to="/signup" className="rounded-md bg-ink px-4 py-3 text-white">Get Started</Link>
            </div>
          </div>
        )}
      </header>

      <main>
        <section id="home" className="hero-section">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[0.82fr_1.18fr] lg:gap-10 lg:px-12 lg:py-24">
            <div className="relative z-10">
              <SectionLabel>Small actions. Daily consistency.</SectionLabel>
              <h1 className="max-w-xl font-display text-[clamp(3.1rem,6vw,5.4rem)] leading-[0.99] tracking-[-0.055em]">
                Become who you <span className="italic">want to be.</span>
              </h1>
              <p className="mt-7 max-w-md text-sm leading-7 text-muted sm:text-[15px]">
                Your future self is built through the little things you do every day. Becoming helps you build better habits, stay consistent, and make intentional progress towards the person you want to become.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button onClick={getStarted} className="inline-flex items-center gap-2 rounded-md bg-ink px-5 py-3.5 text-xs font-semibold text-white transition hover:-translate-y-0.5 hover:bg-stone-700">
                  Start Your Journey <ArrowRight size={15} />
                </button>
                <button onClick={() => goTo("how-it-works")} className="rounded-md border border-stone-400 px-5 py-3.5 text-xs font-semibold transition hover:bg-white">
                  See How It Works
                </button>
              </div>
              <p className="mt-6 text-xs text-stone-500">A little progress, every day.</p>
            </div>
            <div className="pt-2 lg:pl-2">
              <HabitSheet />
            </div>
          </div>
          <div className="hero-bottom-line" />
        </section>

        <section id="about" className="border-b border-stone-200/70">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-16 sm:px-8 md:grid-cols-2 md:py-20 lg:px-12">
            <div className="max-w-lg">
              <SectionLabel>The journey</SectionLabel>
              <h2 className="max-w-md font-display text-4xl leading-[1.08] tracking-tight sm:text-5xl">Growth doesn’t happen all at once.</h2>
              <div className="mt-6 space-y-4 text-sm leading-7 text-muted">
                <p>It happens when you choose to read instead of scroll. When you show up to study, even when it feels difficult. When you keep the promises you make to yourself.</p>
                <p>Becoming gives you a simple space to turn those intentions into daily action and see your progress over time.</p>
                <p>You don’t have to change everything today. You just have to begin.</p>
              </div>
            </div>
            <div className="journal-image relative flex min-h-[290px] items-end overflow-hidden rounded-xl p-7 sm:min-h-[360px] sm:p-10">
              <div className="relative z-10 max-w-[250px]">
                <p className="font-display text-3xl italic leading-tight text-stone-800 sm:text-4xl">Better habits.<br />A brighter future.</p>
                <div className="mt-4 h-px w-24 rotate-[-8deg] bg-stone-700" />
              </div>
              <div className="journal-tag">Becoming</div>
            </div>
          </div>
        </section>

        <section className="border-b border-stone-200/70">
          <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20 lg:px-12">
            <SectionLabel>Made for your growth</SectionLabel>
            <h2 className="max-w-2xl font-display text-4xl tracking-tight sm:text-5xl">Everything starts with showing up.</h2>
            <div className="mt-12 grid gap-9 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
              {features.map(({ icon: Icon, title, description }) => (
                <article key={title} className="group">
                  <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-full border border-stone-300 transition group-hover:border-ink group-hover:bg-white">
                    <Icon size={20} strokeWidth={1.5} />
                  </div>
                  <h3 className="font-display text-xl">{title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted">{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="border-b border-stone-200/70">
          <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20 lg:px-12">
            <SectionLabel>How it works</SectionLabel>
            <h2 className="font-display text-3xl tracking-tight sm:text-4xl">A simple way to become more intentional.</h2>
            <div className="mt-12 grid gap-8 md:grid-cols-3 md:gap-12">
              {[
                ["01", "Decide who you’re becoming", "Identify the areas of your life you want to grow in and choose the habits that support that vision."],
                ["02", "Show up daily", "Use your personal habit sheet to track the small actions you commit to taking each day."],
                ["03", "Look back and grow", "Review your progress, celebrate your consistency, and make adjustments as you continue your journey."],
              ].map(([number, title, body], index) => (
                <div key={number} className="relative border-t border-stone-300 pt-5">
                  <span className="mb-5 flex h-9 w-9 items-center justify-center rounded-full border border-stone-400 text-xs">{number}</span>
                  <h3 className="font-display text-xl">{title}</h3>
                  <p className="mt-3 max-w-sm text-sm leading-6 text-muted">{body}</p>
                  {index < 2 && <ArrowRight className="absolute right-0 top-8 hidden text-stone-400 md:block" size={20} strokeWidth={1.2} />}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="philosophy-section">
          <div className="mx-auto grid max-w-7xl gap-6 px-5 py-14 sm:px-8 md:grid-cols-2 md:items-center lg:px-12">
            <div>
              <SectionLabel>Our philosophy</SectionLabel>
              <h2 className="font-display text-3xl tracking-tight sm:text-4xl">You become what you practise.</h2>
            </div>
            <div className="max-w-lg space-y-3 text-sm leading-6 text-muted">
              <p>You don’t become a better reader by wishing to read more. You become one by reading.</p>
              <p>You don’t become more disciplined by waiting for motivation. You become more disciplined by practising consistency.</p>
              <p>Every small action is a vote for the person you’re becoming. Becoming is your space to make those actions count.</p>
            </div>
          </div>
        </section>

        <section className="border-t border-stone-200/70">
          <div className="mx-auto flex max-w-4xl flex-col items-center px-5 py-16 text-center sm:py-20">
            <SectionLabel>Your next chapter</SectionLabel>
            <h2 className="font-display text-4xl tracking-tight sm:text-5xl">Your becoming starts here.</h2>
            <p className="mt-4 max-w-lg text-sm leading-6 text-muted">You don’t need a perfect plan or a fresh start. You just need a place to begin.</p>
            <button onClick={getStarted} className="mt-7 inline-flex items-center gap-2 rounded-md bg-ink px-6 py-3.5 text-xs font-semibold text-white transition hover:-translate-y-0.5 hover:bg-stone-700">
              Start Your Journey <ArrowRight size={15} />
            </button>
            <p className="mt-4 text-xs text-stone-500">Your next chapter begins with one small step.</p>
          </div>
        </section>
      </main>

      <footer className="border-t border-stone-200/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-7 sm:px-8 md:flex-row md:items-center md:justify-between lg:px-12">
          <div className="flex items-center gap-4">
            <a href="#home" className="font-display text-xl font-bold">Becoming</a>
            <span className="hidden h-6 w-px bg-stone-300 sm:block" />
            <p className="text-xs text-stone-500">A space to grow into the person you’re becoming.</p>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-stone-600">
            <button onClick={() => goTo("home")} className="hover:text-ink">Home</button>
            <button onClick={() => goTo("how-it-works")} className="hover:text-ink">How It Works</button>
            <a href="/login" className="hover:text-ink">Log In</a>
            <button onClick={getStarted} className="hover:text-ink">Get Started</button>
          </div>
          <div className="text-xs text-stone-500 md:text-right">
            <p>Keep growing. Keep showing up. Keep becoming.</p>
            <p className="mt-1">© {new Date().getFullYear()} Becoming. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}