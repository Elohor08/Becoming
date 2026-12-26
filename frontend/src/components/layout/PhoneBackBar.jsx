import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";

/**
 * Phone header with a back button and an optional title (CreateJourneyM.html,
 * GoalDetailsM.html). Goes back in history, or to `fallback` when opened directly.
 */
export default function PhoneBackBar({ title, fallback = "/journeys", action = null }) {
  const navigate = useNavigate();
  function goBack() {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate(fallback);
  }
  return (
    <header className="flex items-center gap-1 border-b border-line bg-cream px-2 py-1.5 md:hidden">
      <button
        type="button"
        onClick={goBack}
        aria-label="Back"
        className="flex h-11 w-11 items-center justify-center rounded-full text-navy hover:bg-hover"
      >
        <ArrowLeft size={20} strokeWidth={1.8} aria-hidden="true" />
      </button>
      {title && <h1 className="m-0 flex-1 text-[17px] font-semibold text-navy">{title}</h1>}
      {action && <div className="ml-auto">{action}</div>}
    </header>
  );
}
