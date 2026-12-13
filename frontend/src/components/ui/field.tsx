import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/** `tone` is the surface the field sits on: sand (cards, modals) or cocoa (header, sidebar). */
export type Tone = "sand" | "cocoa";

const control = (tone: Tone, invalid: boolean) =>
  cn(
    "w-full rounded-lg border-2 px-3 min-h-11 text-base",
    tone === "sand"
      ? "bg-sand-50 text-cocoa-900 border-sand-300 placeholder:text-bark/70"
      : "bg-cocoa-800 text-sand-50 border-cocoa-600 placeholder:text-latte/80",
    invalid && "border-danger-700",
  );

interface FieldShellProps {
  label: string;
  hint?: string;
  error?: string;
  tone?: Tone;
  children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
}

export function FieldShell({ label, hint, error, tone = "sand", children }: FieldShellProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {children({ id, describedBy: note ? noteId : undefined, invalid: !!error })}
      {note && (
        <p
          id={noteId}
          className={cn(
            "text-sm",
            error ? (tone === "sand" ? "font-medium text-danger-700" : "font-medium text-danger-400") : tone === "sand" ? "text-bark" : "text-latte",
          )}
        >
          {note}
        </p>
      )}
    </div>
  );
}

interface BaseProps {
  label: string;
  hint?: string;
  error?: string;
  tone?: Tone;
}

export function Input({ label, hint, error, tone = "sand", className, ...rest }: BaseProps & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <FieldShell label={label} hint={hint} error={error} tone={tone}>
      {({ id, describedBy, invalid }) => (
        <input id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn(control(tone, invalid), className)} {...rest} />
      )}
    </FieldShell>
  );
}

export function Select({ label, hint, error, tone = "sand", className, children, ...rest }: BaseProps & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <FieldShell label={label} hint={hint} error={error} tone={tone}>
      {({ id, describedBy, invalid }) => (
        <select id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn(control(tone, invalid), className)} {...rest}>
          {children}
        </select>
      )}
    </FieldShell>
  );
}

export function Textarea({ label, hint, error, tone = "sand", className, ...rest }: BaseProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <FieldShell label={label} hint={hint} error={error} tone={tone}>
      {({ id, describedBy, invalid }) => (
        <textarea id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} rows={3} className={cn(control(tone, invalid), "py-2", className)} {...rest} />
      )}
    </FieldShell>
  );
}

export function Checkbox({ label, className, ...rest }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cn("inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium", className)}>
      <input type="checkbox" className="h-5 w-5 accent-tq-500" {...rest} />
      {label}
    </label>
  );
}
