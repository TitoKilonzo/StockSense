import { Suspense } from "react";
import { OrdersView } from "@/components/admin/orders";
import { Loading } from "@/components/ui/states";

export const metadata = { title: "Orders" };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <OrdersView />
    </Suspense>
  );
}
