import type { Metadata } from "next";
import { AppPageShell } from "@/components/AppPageShell";

export const metadata: Metadata = {
  title: "ReflectSSB App — Coming Soon",
  description:
    "The ReflectSSB app for Android and iOS is coming soon. All tests, GTO cards, and interview practice are available now on the web.",
  alternates: {
    canonical: "/app",
  },
};

export default function MobileAppPage() {
  return <AppPageShell />;
}
