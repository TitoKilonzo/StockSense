import { Suspense } from "react";
import { AuthExperience } from "@/components/auth/auth-experience";

export const metadata = { title: "Create your account" };

export default function Page() {
  return (
    <Suspense>
      <AuthExperience initial="signup" />
    </Suspense>
  );
}
