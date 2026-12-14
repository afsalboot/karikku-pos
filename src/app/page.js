import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { homePath } from "@/lib/permissions";
export default async function Home() {
  const user = await currentUser();
  redirect(user ? homePath(user) : "/login");
}
