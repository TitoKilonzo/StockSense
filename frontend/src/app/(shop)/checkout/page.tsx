import { CheckoutView } from "@/components/shop/checkout-view";

export const metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl font-extrabold tracking-tight">Checkout</h1>
      <CheckoutView />
    </div>
  );
}
