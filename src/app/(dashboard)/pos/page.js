import { requirePageUser } from "@/lib/page-auth";
import PosWorkspace from "@/components/pos/pos-workspace";

export default async function PosPage({ searchParams }) {
  // POS is permitted for both authenticated roles; the shared layout also checks auth.
  await requirePageUser("/pos");
  return <PosWorkspace duplicateId={(await searchParams).duplicate} />;
}
