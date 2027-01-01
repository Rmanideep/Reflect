import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Lecturette",
  robots: { index: false, follow: false },
};

export default function LecturetteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
