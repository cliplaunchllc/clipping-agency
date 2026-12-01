import { auth } from "@/auth";
import { redirect } from "next/navigation";
import CrmDashboard from "@/components/agency/CrmDashboard";

export default async function CrmPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "agency") redirect("/login");
  return <CrmDashboard />;
}
