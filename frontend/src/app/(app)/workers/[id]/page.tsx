import type { Metadata } from "next";
import { WorkerProfileView } from "./view";

export const metadata: Metadata = {
  title: "Worker profile",
};

export default async function WorkerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WorkerProfileView id={id} />;
}
