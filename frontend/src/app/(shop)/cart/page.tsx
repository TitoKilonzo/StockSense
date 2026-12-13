import { CartView } from "@/components/shop/cart-view";

export const metadata = { title: "Your cart" };

export default function CartPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl font-extrabold tracking-tight">Your cart</h1>
      <CartView />
    </div>
  );
}
