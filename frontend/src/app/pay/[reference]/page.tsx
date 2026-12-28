import type { Metadata } from "next";
import { Suspense } from "react";
import { FullScreenLoader } from "@/components/ui/spinner";
import { MockCheckoutView } from "./view";

export const metadata: Metadata = {
  title: "Checkout",
};

export default async function MockPayPage({
  params,
}: {
  params: Promise<{ reference: string }>;
}) {
  const { reference } = await params;
  return (
    <Suspense fallback={<FullScreenLoader label="Opening checkout…" />}>
      <MockCheckoutView reference={reference} />
    </Suspense>
  );
}
