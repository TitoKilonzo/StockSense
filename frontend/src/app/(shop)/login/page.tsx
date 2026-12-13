import { Suspense } from "react";
import { AuthForm } from "@/components/shop/auth-form";
import { AuthShell } from "@/components/shop/auth-shell";

export const metadata = { title: "Sign in" };

export default function Page() {
  return (
    <AuthShell title="Sign in" intro="Welcome back. Sign in to check out and see your receipts.">
      <Suspense>
        <AuthForm mode="login" />
      </Suspense>
    </AuthShell>
  );
}
