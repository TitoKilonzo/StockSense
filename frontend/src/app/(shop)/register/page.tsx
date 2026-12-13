import { Suspense } from "react";
import { AuthForm } from "@/components/shop/auth-form";
import { AuthShell } from "@/components/shop/auth-shell";

export const metadata = { title: "Create your account" };

export default function Page() {
  return (
    <AuthShell title="Create your account" intro="One account for your cart, your orders and your receipts.">
      <Suspense>
        <AuthForm mode="register" />
      </Suspense>
    </AuthShell>
  );
}
