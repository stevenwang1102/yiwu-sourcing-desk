import { PickScreen } from "@/components/pick-screen";
import { Suspense } from "react";

export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">正在打开热度选品…</p>}>
      <PickScreen />
    </Suspense>
  );
}
