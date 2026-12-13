import { Suspense } from "react";
import { ProductDetail } from "@/components/shop/product-detail";
import { Loading } from "@/components/ui/states";

async function Resolved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductDetail id={id} />;
}

export default function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading label="Loading product" />}>
      <Resolved params={params} />
    </Suspense>
  );
}
