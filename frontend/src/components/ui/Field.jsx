import { forwardRef, useId } from "react";
import { Check } from "lucide-react";

const CONTROL =
  "w-full rounded-field border bg-white px-2.5 text-sm text-navy placeholder:text-ink-3/70 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-coral";

function controlBorder(error) {
  return error ? "border-danger" : "border-field";
}

/** Label + control + hint/error, wired together with ids for screen readers. */
function FieldShell({ id, label, labelAside, hint, error, children, className = "" }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-medium text-navy">
          {label}
        </label>
        {labelAside}
      </div>
      {children}
      {error ? (
        <span id={`${id}-error`} className="text-xs font-medium text-danger" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span id={`${id}-hint`} className="text-xs text-ink-3">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

function describedBy(id, hint, error) {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

export const Input = forwardRef(function Input(
  { id, label, labelAside, hint, error, className = "", inputClassName = "", trailing, ...props },
  ref
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} labelAside={labelAside} hint={hint} error={error} className={className}>
      <div className="relative">
        <input
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fieldId, hint, error)}
          className={`${CONTROL} h-10 ${controlBorder(error)} ${trailing ? "pr-16" : ""} ${inputClassName}`}
          {...props}
        />
        {trailing && <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>}
      </div>
    </FieldShell>
  );
});

export const Select = forwardRef(function Select(
  { id, label, hint, error, className = "", children, ...props },
  ref
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} className={className}>
      <select
        ref={ref}
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={`${CONTROL} h-10 ${controlBorder(error)}`}
        {...props}
      >
        {children}
      </select>
    </FieldShell>
  );
});

export const Textarea = forwardRef(function Textarea(
  { id, label, hint, error, rows = 4, className = "", ...props },
  ref
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} className={className}>
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={`${CONTROL} py-2 ${controlBorder(error)}`}
        {...props}
      />
    </FieldShell>
  );
});

/** Checkbox with its label beside it. 36px minimum row height. */
export const Checkbox = forwardRef(function Checkbox({ id, children, error, className = "", ...props }, ref) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={className}>
      <label htmlFor={fieldId} className="flex min-h-9 items-start gap-2.5 py-1.5 text-sm text-navy">
        <input
          ref={ref}
          id={fieldId}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          className="mt-0.5 h-[18px] w-[18px] flex-none accent-coral"
          {...props}
        />
        <span>{children}</span>
      </label>
      {error && (
        <span id={`${fieldId}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </span>
      )}
    </div>
  );
});

/** On/off switch (role="switch"). */
export function Switch({ checked, onChange, label, description, id, disabled = false }) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <span className="flex flex-col">
        <label htmlFor={fieldId} className="text-sm font-medium text-navy">
          {label}
        </label>
        {description && <span className="text-meta text-ink-3">{description}</span>}
      </span>
      <button
        id={fieldId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange?.(!checked)}
        className={`relative h-7 w-12 flex-none rounded-full transition-colors disabled:opacity-40 ${
          checked ? "bg-coral" : "bg-line"
        }`}
      >
        <span
          className={`absolute top-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-toggle transition-transform ${
            checked ? "translate-x-[22px]" : "translate-x-0.5"
          }`}
        >
          {checked && <Check size={12} strokeWidth={3} className="text-coral" aria-hidden="true" />}
        </span>
      </button>
    </div>
  );
}
