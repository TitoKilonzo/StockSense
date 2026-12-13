import { Suspense } from "react";
import { OrderAdminDetail } from "@/components/admin/orders";
import { Loading } from "@/components/ui/states";

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderAdminDetail id={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Resolved params={params} />
    </Suspense>
  );
}
