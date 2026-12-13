import { Suspense } from "react";
import { Catalogue } from "@/components/shop/catalogue";
import { Loading } from "@/components/ui/states";
import { SHOP_NAME } from "@/lib/config";

export default function Home() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Shop at {SHOP_NAME}</h1>
      <Suspense fallback={<Loading label="Loading the shop" />}>
        <Catalogue />
      </Suspense>
    </div>
  );
}
