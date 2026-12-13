import { Suspense } from "react";
import { AuthForm } from "@/components/shop/auth-form";

export const metadata = { title: "Create your account" };

export default function Page() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl font-extrabold tracking-tight">Create your account</h1>
      <Suspense>
        <AuthForm mode="register" />
      </Suspense>
    </div>
  );
}
