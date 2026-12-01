import { auth } from "@/auth";
import { redirect } from "next/navigation";
import CrmCompanyPage from "@/components/agency/CrmCompanyPage";

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "agency") redirect("/login");
  const { id } = await params;
  return <CrmCompanyPage id={id} />;
}
