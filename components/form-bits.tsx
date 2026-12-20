import type { ReactNode } from "react";

/** Small form building blocks shared by the add form, the edit view and the auth modal. */

const fieldBase =
  "w-full bg-plum px-4 py-2.5 text-sm text-ink placeholder:text-mauve/60 outline-none ring-1 ring-mauve/20 focus:ring-lavender/70";
export const inputClass = `${fieldBase} rounded-full`;
export const textareaClass = `${fieldBase} resize-y rounded-2xl`;

export const primaryButtonClass =
  "rounded-full bg-lavender px-5 py-2.5 text-sm font-semibold text-plum transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lavender disabled:cursor-not-allowed disabled:opacity-50";
export const ghostButtonClass =
  "rounded-full px-4 py-2 text-sm font-medium text-lavender ring-1 ring-inset ring-lavender/40 transition hover:bg-lavender/10 focus-visible:outline-2 focus-visible:outline-lavender disabled:cursor-not-allowed disabled:opacity-50";

export function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-xs font-medium text-mauve">
          {label}
        </label>
      ) : (
        <span className="text-xs font-medium text-mauve">{label}</span>
      )}
      {children}
    </div>
  );
}

export function FieldError({ children }: { children: ReactNode }) {
  return <span className="text-xs text-[#f3a8b8]">{children}</span>;
}

/** A readable error/notice box (role="alert" for errors, "status" for info). */
export function Notice({
  tone = "error",
  children,
}: {
  tone?: "error" | "info";
  children: ReactNode;
}) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={
        tone === "error"
          ? "rounded-2xl bg-[#f3a8b8]/10 px-4 py-2.5 text-sm text-[#f3a8b8] ring-1 ring-inset ring-[#f3a8b8]/30"
          : "rounded-2xl bg-lavender/10 px-4 py-2.5 text-sm text-lavender ring-1 ring-inset ring-lavender/25"
      }
    >
      {children}
    </p>
  );
}

export function Segmented<T>({
  label,
  value,
  options,
  render,
  onChange,
  disabled = false,
}: {
  label: string;
  value: T;
  options: T[];
  render: (v: T) => string;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex flex-wrap gap-1 rounded-3xl bg-plum p-1 sm:rounded-full"
    >
      {options.map((opt) => {
        const on = opt === value;
        return (
          <button
            key={String(opt)}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(opt)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-lavender disabled:opacity-60 ${
              on ? "bg-lavender text-plum" : "text-mauve hover:text-ink"
            }`}
          >
            {render(opt)}
          </button>
        );
      })}
    </div>
  );
}

export function StarPicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          onClick={() => onChange(value === n ? null : n)}
          className={`text-2xl leading-none transition hover:scale-110 ${
            value != null && n <= value ? "text-lavender" : "text-mauve/35"
          }`}
        >
          ★
        </button>
      ))}
      <button
        type="button"
        onClick={() => onChange(null)}
        className="ml-2 text-xs text-mauve hover:text-ink"
      >
        {value == null ? "No rating" : "Clear"}
      </button>
    </div>
  );
}
