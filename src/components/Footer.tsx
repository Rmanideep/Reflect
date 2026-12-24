import Link from "next/link";
import { AuthModalMode } from "@/components/AuthModal";
import { Logo } from "@/components/Logo";

export function Footer({
  onOpenAuth,
}: {
  onOpenAuth?: (mode: AuthModalMode) => void;
}) {
  return (
    <footer className="mt-6 px-3 pb-4 sm:px-5 sm:pb-6">
      <div className="glass mx-auto flex max-w-7xl flex-col gap-6 rounded-[1.75rem] px-6 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-sm font-semibold tracking-tight text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          <Logo className="h-4 w-4" />
          <span className="wordmark text-[1.15rem]">Reflect</span>
        </Link>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-6 text-xs font-medium text-muted"
        >
          <a href="#product-tour" className="transition-colors hover:text-ink">
            Tour
          </a>
          <a href="#how-it-works" className="transition-colors hover:text-ink">
            How it works
          </a>
          <a href="#about" className="transition-colors hover:text-ink">
            Tests
          </a>
          <a href="#pricing" className="transition-colors hover:text-ink">
            Pricing
          </a>
          {onOpenAuth ? (
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="transition-colors hover:text-ink"
            >
              Sign in
            </button>
          ) : (
            <Link href="/login" className="transition-colors hover:text-ink">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </footer>
  );
}
