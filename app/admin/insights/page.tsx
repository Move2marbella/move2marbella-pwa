import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "../../lib/admin-auth";
import { InsightEditor } from "./insight-editor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Insights admin | Move2Marbella",
  robots: { index: false, follow: false },
};

export default async function InsightAdminPage() {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  return <InsightEditor canTranslate={Boolean(process.env.OPENAI_API_KEY)} canPublish={Boolean(process.env.GITHUB_CONTENT_TOKEN)} />;
}
