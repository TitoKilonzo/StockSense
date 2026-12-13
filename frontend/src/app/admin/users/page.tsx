import { Suspense } from "react";
import { RequireRole } from "@/components/admin/shell";
import { UsersView } from "@/components/admin/users";
import { Loading } from "@/components/ui/states";


export const metadata = { title: "Users" };

export default function Page() {
  return (
    <RequireRole roles={["admin"]}>
      <Suspense fallback={<Loading />}>
        <UsersView />
      </Suspense>
    </RequireRole>
  );
}
