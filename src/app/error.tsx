"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[70vh] items-center justify-center px-6">
      <div className="glass w-full max-w-md rounded-[1.75rem] p-8 text-center">
        <h1 className="font-serif text-2xl font-normal text-ink">This page hit a problem</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Your saved answers and reports are safe. Try loading the page again.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => retry()}
            className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
          >
            Try again
          </button>
          <Link
            href="/dashboard"
            className="rounded-full border border-white/70 bg-white/60 px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-subtle"
          >
            Go to dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
