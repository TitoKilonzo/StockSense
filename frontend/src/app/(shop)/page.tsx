import { PackageCheck, ReceiptText, Smartphone } from "lucide-react";
import { Suspense } from "react";
import { Catalogue } from "@/components/shop/catalogue";
import { ButtonLink } from "@/components/ui/button";
import { Loading } from "@/components/ui/states";

const PROMISES = [
  { Icon: PackageCheck, title: "Only what is on the shelf", text: "Stock levels are live. If it says in stock, it is." },
  { Icon: Smartphone, title: "Pay with M-Pesa", text: "Enter your PIN on your phone when the prompt arrives." },
  { Icon: ReceiptText, title: "A receipt for every order", text: "Find it again any time under My orders." },
];

export default function Home() {
  return (
    <div className="flex flex-col gap-12">
      {/* Full-bleed hero: breaks out of the page container and sits flush under the header. */}
      <section
        aria-labelledby="hero-title"
        className="relative left-1/2 -mt-8 w-screen -translate-x-1/2 overflow-hidden bg-cocoa-950 bg-cover bg-right"
        style={{ backgroundImage: "url(/images/hero.webp)" }}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-cocoa-950 via-cocoa-950/85 to-cocoa-950/10 max-md:bg-cocoa-950/75" aria-hidden />
        <div className="relative mx-auto flex min-h-[26rem] max-w-6xl flex-col justify-center gap-6 px-4 py-14 md:min-h-[30rem]">
          <h1 id="hero-title" className="max-w-xl font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
            Everyday essentials, ready when you are.
          </h1>
          <p className="max-w-md text-lg text-sand-100">Browse what is in stock right now, pay with M-Pesa on your phone and keep every receipt.</p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="#shop">Start shopping</ButtonLink>
            <ButtonLink href="/orders" variant="secondary">
              My orders
            </ButtonLink>
          </div>
        </div>
      </section>

      <ul className="grid gap-4 sm:grid-cols-3" aria-label="Why shop here">
        {PROMISES.map(({ Icon, title, text }) => (
          <li key={title} className="flex items-start gap-4 rounded-xl bg-cocoa-800 p-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-cocoa-950 text-sand-100">
              <Icon className="h-6 w-6" aria-hidden strokeWidth={1.75} />
            </span>
            <span>
              <span className="block font-display text-lg font-bold">{title}</span>
              <span className="text-latte">{text}</span>
            </span>
          </li>
        ))}
      </ul>

      <section id="shop" aria-labelledby="shop-title" className="flex scroll-mt-24 flex-col gap-6">
        <h2 id="shop-title" className="text-3xl font-extrabold tracking-tight">
          What are you shopping for?
        </h2>
        <Suspense fallback={<Loading label="Loading the shop" />}>
          <Catalogue />
        </Suspense>
      </section>
    </div>
  );
}
