import { ShieldCheck, Smartphone } from "lucide-react";
import type { ReactNode } from "react";

/** Sign-in and register pages: the form on the left, the shelf picture on the right from tablet width up. */
export function AuthShell({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="grid overflow-hidden rounded-2xl bg-cocoa-800 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <div className="flex flex-col gap-5 p-6 sm:p-10">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight">{title}</h1>
          <p className="mt-2 max-w-md text-latte">{intro}</p>
        </div>
        {children}
      </div>
      <aside
        aria-hidden
        className="relative hidden min-h-[28rem] overflow-hidden md:block"
      >
        {/* A real img so the browser skips it entirely on phones, where this panel is hidden. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/hero.webp" alt="" width={1920} height={760} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover object-[78%_center]" />
        <div className="absolute inset-0 bg-gradient-to-t from-cocoa-950 via-cocoa-950/40 to-cocoa-950/10" />
        <ul className="absolute inset-x-0 bottom-0 flex flex-col gap-3 p-8 text-sand-50">
          <li className="flex items-center gap-3">
            <Smartphone className="h-5 w-5 shrink-0" aria-hidden /> Pay with M-Pesa in two taps
          </li>
          <li className="flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden /> Your sign-in stays in a secure cookie
          </li>
        </ul>
      </aside>
    </div>
  );
}
