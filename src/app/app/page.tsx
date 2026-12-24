import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "ReflectSSB App — Coming Soon",
  description:
    "The ReflectSSB app for Android and iOS is coming soon. All tests, GTO cards, and interview practice are available now on the web.",
  alternates: {
    canonical: "/app",
  },
};

export default function MobileAppPage() {
  return (
    <div className="flex min-h-screen flex-col text-ink">
      <Navbar />

      <main className="flex flex-1 items-center">
        <section className="section-shell w-full py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-12 lg:gap-16">
            {/* Editorial Copy */}
            <div className="max-w-lg lg:col-span-6">
              <h1 className="type-display text-ink">ReflectSSB App</h1>

              <p className="type-lede">
                Coming soon to Android and iOS. Your account, saved answers, and
                reports from the web will be waiting there the day it launches.
              </p>

              <p className="mt-4 text-sm leading-relaxed text-muted">
                Until then, all four psychology tests, 50+ GTO cards, and
                interview practice are ready right here in your browser.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3">
                <Link href="/signup" className="btn-primary min-h-12 px-6">
                  Use Reflect on web
                </Link>
                <Link href="/" className="btn-secondary min-h-12 px-6">
                  Back to home
                </Link>
              </div>
            </div>

            {/* Minimal Phone Showcase */}
            <div className="flex justify-center lg:col-span-6 lg:justify-end">
              <div className="w-full max-w-[330px] rounded-[3rem] border-[7px] border-[#1c1c1e] bg-white p-3.5 shadow-[0_32px_80px_rgb(22_39_24_/_0.14)] sm:max-w-[350px]">
                {/* Dynamic island / speaker */}
                <div className="mx-auto h-5 w-24 rounded-full bg-[#1c1c1e]" />

                {/* Clean white screen: green icon tile, name, small phrase */}
                <div className="flex min-h-[500px] flex-col items-center justify-center px-8 text-center sm:min-h-[540px]">
                  <div className="flex h-20 w-20 items-center justify-center rounded-[1.5rem] bg-[#162718] shadow-[0_12px_28px_rgb(22_39_24_/_0.22)]">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                      className="h-11 w-11"
                    >
                      <circle
                        cx="12"
                        cy="12"
                        r="9"
                        stroke="#f4f6f2"
                        strokeWidth="1.5"
                      />
                      <path
                        d="M12 3a9 9 0 0 1 0 18Z"
                        fill="#f4f6f2"
                      />
                    </svg>
                  </div>
                  <p className="wordmark mt-6 text-[1.8rem] text-ink">
                    ReflectSSB
                  </p>
                  <p className="mt-2 max-w-[16rem] font-serif text-sm italic leading-relaxed text-muted">
                    &ldquo;You are what you think you are.&rdquo;
                  </p>
                </div>

                {/* Home indicator */}
                <div className="mx-auto h-1 w-28 rounded-full bg-[#1c1c1e]/20" />
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
