import { Suspense } from "react";
import { AuthExperience } from "@/components/auth/auth-experience";

export const metadata = { title: "Sign in" };

export default function Page() {
  return (
    <Suspense>
      <AuthExperience initial="signin" />
    </Suspense>
  );
}
