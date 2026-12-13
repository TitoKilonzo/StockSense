import type { ReactNode } from "react";
import { Spinner } from "./button";

type SurfaceTone = "cocoa" | "sand";

export function Loading({ label = "Loading", tone = "cocoa" }: { label?: string; tone?: SurfaceTone }) {
  return (
    <div role="status" className={`flex items-center gap-3 py-10 ${tone === "sand" ? "text-bark" : "text-latte"}`}>
      <Spinner className="h-5 w-5" />
      <span>{label}…</span>
    </div>
  );
}

export function EmptyState({ title, children, action, tone = "cocoa" }: { title: string; children?: ReactNode; action?: ReactNode; tone?: SurfaceTone }) {
  const sand = tone === "sand";
  return (
    <div className={`rounded-xl border-2 border-dashed px-6 py-10 text-center ${sand ? "border-sand-400" : "border-cocoa-600"}`}>
      <h2 className="text-xl font-bold">{title}</h2>
      {children && <p className={`mx-auto mt-2 max-w-sm ${sand ? "text-bark" : "text-latte"}`}>{children}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

/** Says what went wrong and offers the way out. */
export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border-l-[6px] border-danger-700 bg-sand-50 px-4 py-3 text-cocoa-900">
      <p className="font-medium">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-1 text-sm font-semibold underline underline-offset-4">
          Try again
        </button>
      )}
    </div>
  );
}
