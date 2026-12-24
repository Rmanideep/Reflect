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

              {/* Store badges (coming soon) */}
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <div
                  aria-disabled="true"
                  className="inline-flex items-center gap-2.5 rounded-xl border border-[#1c1c1e]/15 bg-[#1c1c1e] px-4 py-2 text-[#f4f6f2] opacity-90"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5 shrink-0"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.32c.68-.83 1.14-1.97 1.02-3.12-.98.04-2.17.65-2.87 1.48-.63.72-1.18 1.89-1.03 3.01 1.1.09 2.2-.55 2.88-1.37Z" />
                  </svg>
                  <div className="leading-tight">
                    <p className="text-[10px] opacity-75">Coming soon on</p>
                    <p className="text-sm font-medium">App Store</p>
                  </div>
                </div>

                <div
                  aria-disabled="true"
                  className="inline-flex items-center gap-2.5 rounded-xl border border-[#1c1c1e]/15 bg-[#1c1c1e] px-4 py-2 text-[#f4f6f2] opacity-90"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5 shrink-0"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M3.609 1.814 13.792 12 3.61 22.186a.996.996 0 0 1-.61-.92V2.734a1 1 0 0 1 .609-.92Zm10.89 10.893 2.302 2.302-10.937 6.333 8.635-8.635Zm3.199-3.198 2.807 1.626a1 1 0 0 1 0 1.73l-2.808 1.626L15.206 12l2.492-2.491ZM5.864 2.658 16.8 8.99l-2.302 2.302-8.634-8.634Z" />
                  </svg>
                  <div className="leading-tight">
                    <p className="text-[10px] opacity-75">Coming soon on</p>
                    <p className="text-sm font-medium">Google Play</p>
                  </div>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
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
