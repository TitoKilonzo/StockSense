import { Suspense } from "react";
import { AuthForm } from "@/components/shop/auth-form";

export const metadata = { title: "Sign in" };

export default function Page() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl font-extrabold tracking-tight">Sign in</h1>
      <Suspense>
        <AuthForm mode="login" />
      </Suspense>
    </div>
  );
}
