import { Suspense } from "react";
import { AnalyticsView } from "@/components/admin/analytics";
import { RequireRole } from "@/components/admin/shell";
import { Loading } from "@/components/ui/states";
import { MANAGER_ROLES } from "@/lib/session";

export const metadata = { title: "Analytics" };

export default function Page() {
  return (
    <RequireRole roles={MANAGER_ROLES}>
      <Suspense fallback={<Loading />}>
        <AnalyticsView />
      </Suspense>
    </RequireRole>
  );
}
