import type { Metadata } from "next";
import { LandingShell } from "@/components/LandingShell";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: true },
  alternates: {
    canonical: "/login",
  },
};

export default function LoginPage() {
  return <LandingShell initialAuthMode="login" />;
}
