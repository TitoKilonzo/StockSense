import { Suspense } from "react";
import { PageHead } from "@/components/admin/sheet";
import { OrderDetail } from "@/components/shop/order-detail";
import { Loading } from "@/components/ui/states";

async function Resolved({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ prompt?: string }> }) {
  const [{ id }, { prompt }] = await Promise.all([params, searchParams]);
  return <OrderDetail id={id} promptFailed={prompt === "failed"} />;
}

export default function OrderPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ prompt?: string }> }) {
  return (
    <>
      <PageHead title="Your receipt" />
      <Suspense fallback={<Loading label="Loading your receipt" />}>
        <Resolved {...props} />
      </Suspense>
    </>
  );
}
