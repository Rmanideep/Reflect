import type { Metadata } from "next";
import { LandingShell } from "@/components/LandingShell";

export const metadata: Metadata = {
  title: "Create an account",
  robots: { index: false, follow: true },
  alternates: {
    canonical: "/signup",
  },
};

export default function SignupPage() {
  return <LandingShell initialAuthMode="signup" />;
}
