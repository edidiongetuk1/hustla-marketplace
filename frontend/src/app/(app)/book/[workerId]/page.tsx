import type { Metadata } from "next";
import { BookingFormView } from "./view";

export const metadata: Metadata = {
  title: "Book a worker",
};

export default async function BookWorkerPage({
  params,
}: {
  params: Promise<{ workerId: string }>;
}) {
  const { workerId } = await params;
  return <BookingFormView workerId={workerId} />;
}
