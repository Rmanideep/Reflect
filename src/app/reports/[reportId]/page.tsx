import { redirect } from "next/navigation";

export default async function ReportRedirect({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params;
  redirect(`/reports/${reportId}/analysis`);
}
