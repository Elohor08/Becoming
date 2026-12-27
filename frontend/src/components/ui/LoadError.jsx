import { RefreshCw } from "lucide-react";
import Button from "./Button";

/**
 * When a page couldn't load (SystemStates.html, "Errors"): say what happened,
 * reassure that saved work is safe, and offer a way forward.
 */
export default function LoadError({ what = "this page", onRetry, className = "" }) {
  return (
    <div role="alert" className={`flex flex-col items-start gap-3 rounded-dialog border border-edge bg-white p-5 shadow-[0_6px_22px_rgba(20,33,61,.05)] ${className}`}>
      <div className="flex flex-col gap-1">
        <p className="m-0 text-[15px] font-semibold text-navy">We couldn&apos;t load {what}</p>
        <p className="m-0 text-sm text-ink-2">Check your connection and try again. Nothing you saved has been lost.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {onRetry && (
          <Button size="sm" onClick={onRetry}>
            <RefreshCw size={14} strokeWidth={2} aria-hidden="true" />
            Try again
          </Button>
        )}
        <Button variant="secondary" size="sm" to="/home">
          Go to Today
        </Button>
      </div>
    </div>
  );
}
