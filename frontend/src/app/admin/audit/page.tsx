import { Suspense } from "react";
import { RequireRole } from "@/components/admin/shell";
import { AuditView } from "@/components/admin/audit";
import { Loading } from "@/components/ui/states";


export const metadata = { title: "Audit log" };

export default function Page() {
  return (
    <RequireRole roles={["admin"]}>
      <Suspense fallback={<Loading />}>
        <AuditView />
      </Suspense>
    </RequireRole>
  );
}
