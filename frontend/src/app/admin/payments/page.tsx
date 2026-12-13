import { Suspense } from "react";
import { RequireRole } from "@/components/admin/shell";
import { PaymentsView } from "@/components/admin/payments";
import { Loading } from "@/components/ui/states";
import { MANAGER_ROLES } from "@/lib/session";

export const metadata = { title: "Payments" };

export default function Page() {
  return (
    <RequireRole roles={MANAGER_ROLES}>
      <Suspense fallback={<Loading />}>
        <PaymentsView />
      </Suspense>
    </RequireRole>
  );
}
