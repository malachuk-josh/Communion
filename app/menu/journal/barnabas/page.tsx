import { Suspense } from "react";
import Barnabas from "@/components/Barnabas";

export default function BarnabasPage() {
  return (
    <Suspense fallback={null}>
      <Barnabas />
    </Suspense>
  );
}
