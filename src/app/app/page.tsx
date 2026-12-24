import type { Metadata } from "next";
import Link from "next/link";
import { Check, Smartphone } from "lucide-react";
import { Footer } from "@/components/Footer";
import { Logo } from "@/components/Logo";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "ReflectSSB App — Coming Soon",
  description:
    "The ReflectSSB mobile app for iOS and Android is coming soon. Practise TAT, WAT, SRT, SDT, GTO Lecturette, and Personal Interview anywhere.",
  alternates: {
    canonical: "/app",
  },
};

const plannedFeatures = [
  "Timed TAT, WAT, SRT, and SDT drills with bell cues in your pocket",
  "Record 3-minute GTO Lecturettes on any of the 50+ cards anywhere",
  "Daily Personal Interview voice practice synced with your PIQ",
  "Full offline access to your saved reports, notes, and SSB countdown",
];

export default function MobileAppPage() {
  return (
    <div className="flex min-h-screen flex-col text-ink">
      <Navbar />

      <main className="flex-1">
        <section className="section-shell py-14 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-16">
            {/* Editorial Copy */}
            <div className="max-w-xl lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-accent/20 bg-white/75 px-3.5 py-1.5 text-xs font-medium text-accent">
                <Smartphone className="h-3.5 w-3.5" strokeWidth={1.8} />
                Coming soon on Android &amp; iOS
              </div>

              <h1 className="type-display mt-5 text-ink">
                ReflectSSB, in your pocket.
              </h1>

              <p className="type-lede">
                We are building the native ReflectSSB mobile app so you can
                practise quietly every morning, record talks on the go, and keep
                your SSB countdown one tap away.
              </p>

              <ul className="mt-7 space-y-3 border-t border-hairline pt-6 text-sm text-ink">
                {plannedFeatures.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                      strokeWidth={2}
                    />
                    <span className="leading-relaxed text-muted">{item}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-9 flex flex-wrap items-center gap-3">
                <Link href="/signup" className="btn-primary min-h-12 px-6">
                  Use Reflect on web free
                </Link>
                <Link href="/" className="btn-secondary min-h-12 px-6">
                  Back to home
                </Link>
              </div>
            </div>

            {/* Clean Phone Preview */}
            <div className="flex justify-center lg:col-span-6 lg:justify-end">
              <div className="w-full max-w-[300px] rounded-[2.75rem] border-[6px] border-[#1c1c1e] bg-[#f4f6f2] p-3 shadow-[0_28px_70px_rgb(22_39_24_/_0.22)]">
                {/* Speaker notch */}
                <div className="mx-auto mb-4 h-5 w-24 rounded-full bg-[#1c1c1e]" />

                <div className="space-y-4 rounded-[2rem] bg-white px-5 py-6">
                  {/* App Header */}
                  <div className="flex flex-col items-center py-4 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-hairline bg-[#f7f8f6] shadow-sm">
                      <Logo className="h-9 w-9" />
                    </div>
                    <p className="wordmark mt-3 text-[1.45rem] text-ink">
                      ReflectSSB
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Psychology · GTO · Interview
                    </p>
                  </div>

                  {/* Mini App Surface */}
                  <div className="rounded-2xl bg-[#162718] p-4 text-[#f4f6f2]">
                    <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#d7e3d0]/80">
                      Release Status
                    </p>
                    <p className="mt-1 font-serif text-2xl leading-tight">
                      Coming Soon
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#d7e3d0]/75">
                      Every account and saved test on the web will sync
                      automatically when the app launches.
                    </p>
                  </div>

                  {/* Platform pills */}
                  <div className="grid grid-cols-2 gap-2 text-center text-xs font-medium text-ink">
                    <div className="rounded-xl border border-hairline bg-[#f7f8f6] py-2.5">
                      Android
                    </div>
                    <div className="rounded-xl border border-hairline bg-[#f7f8f6] py-2.5">
                      iOS
                    </div>
                  </div>
                </div>

                {/* Home indicator */}
                <div className="mx-auto mt-4 h-1 w-24 rounded-full bg-[#1c1c1e]/20" />
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
