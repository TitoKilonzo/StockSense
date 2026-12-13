import { OrdersList } from "@/components/shop/orders-list";

export const metadata = { title: "My orders" };

export default function OrdersPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl font-extrabold tracking-tight">My orders</h1>
      <OrdersList />
    </div>
  );
}
