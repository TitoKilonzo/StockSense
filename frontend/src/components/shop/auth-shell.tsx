import { ArrowLeft, BellRing, Boxes, ShieldCheck, Smartphone } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

const PILLS = [
  { Icon: Boxes, text: "Stock counts change with every sale", position: "left-8 top-10", delay: "0s" },
  { Icon: Smartphone, text: "M-Pesa confirms each payment", position: "right-8 top-1/3", delay: "3s" },
  { Icon: BellRing, text: "Reorder alerts before shelves empty", position: "left-8 top-[58%]", delay: "6s" },
] as const;

/** Sign-in and register pages: the form on the left, a quietly animated shelf scene on the right from tablet width up. */
export function AuthShell({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="grid overflow-hidden rounded-2xl bg-cocoa-800 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <div className="flex flex-col gap-6 p-6 sm:p-10">
        <Link
          href="/"
          className="inline-flex min-h-10 w-fit items-center gap-2 rounded-full border border-latte/50 px-4 text-sm font-semibold hover:bg-cocoa-700"
        >
          <ArrowLeft aria-hidden className="h-4 w-4" />
          Back home
        </Link>
        <div className="animate-rise">
          <h1 className="text-4xl font-extrabold tracking-tight">{title}</h1>
          <p className="mt-2 max-w-md text-latte">{intro}</p>
        </div>
        <div className="animate-rise [animation-delay:120ms]">{children}</div>
      </div>
      <aside aria-hidden className="relative hidden min-h-[30rem] overflow-hidden md:block">
        {/* A real img so the browser skips it entirely on phones, where this panel is hidden. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/hero.webp" alt="" width={1920} height={760} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover object-[78%_center]" />
        <div className="absolute inset-0 bg-gradient-to-t from-cocoa-950 via-cocoa-950/55 to-cocoa-950/20" />
        {PILLS.map(({ Icon, text, position, delay }) => (
          <p
            key={text}
            style={{ animationDelay: delay }}
            className={`absolute ${position} flex max-w-[16rem] items-center gap-2.5 rounded-full bg-sand-50 px-4 py-2.5 text-sm font-semibold text-cocoa-900 shadow-lg animate-pill motion-reduce:animate-none`}
          >
            <Icon className="h-4 w-4 shrink-0 text-cocoa-700" aria-hidden />
            {text}
          </p>
        ))}
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-4 p-8 text-sand-50">
          <div className="flex h-16 items-end gap-1.5" role="presentation">
            {[0.9, 0.55, 0.75, 0.4, 0.85, 0.65, 0.5].map((h, i) => (
              <span
                key={i}
                style={{ height: `${h * 100}%`, animationDelay: `${i * 0.4}s`, animationDuration: `${3.6 + (i % 3)}s` }}
                className="w-4 origin-bottom rounded-t bg-tq-400 animate-level motion-reduce:animate-none"
              />
            ))}
          </div>
          <ul className="flex flex-col gap-3">
            <li className="flex items-center gap-3">
              <Smartphone className="h-5 w-5 shrink-0" aria-hidden /> Pay with M-Pesa in two taps
            </li>
            <li className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden /> Your sign-in stays in a secure cookie
            </li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
