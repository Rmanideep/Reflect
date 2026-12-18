import type { Metadata } from "next";
import { LandingShell } from "@/components/LandingShell";

export const metadata: Metadata = {
  alternates: {
    canonical: "/signup",
  },
};

export default function SignupPage() {
  return <LandingShell initialAuthMode="signup" />;
}
