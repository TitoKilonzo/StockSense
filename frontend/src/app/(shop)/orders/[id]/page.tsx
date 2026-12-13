import { Suspense } from "react";
import { OrderDetail } from "@/components/shop/order-detail";
import { Loading } from "@/components/ui/states";

async function Resolved({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ prompt?: string }> }) {
  const [{ id }, { prompt }] = await Promise.all([params, searchParams]);
  return <OrderDetail id={id} promptFailed={prompt === "failed"} />;
}

export default function OrderPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ prompt?: string }> }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl font-extrabold tracking-tight">Your receipt</h1>
      <Suspense fallback={<Loading label="Loading your receipt" />}>
        <Resolved {...props} />
      </Suspense>
    </div>
  );
}
