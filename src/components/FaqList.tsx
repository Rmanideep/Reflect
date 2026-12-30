import { ChevronDown } from "lucide-react";
import type { FaqItem } from "@/lib/seo-content";

export function FaqList({ items }: { items: FaqItem[] }) {
  return (
    <div className="divide-y divide-hairline">
      {items.map((item) => (
        <details key={item.question} className="group py-4">
          <summary className="cursor-pointer list-none text-left text-[15px] font-medium text-ink marker:content-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
            <span className="flex items-start justify-between gap-4">
              <span>{item.question}</span>
              <ChevronDown
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180"
              />
            </span>
          </summary>
          <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-muted">
            {item.answer}
          </p>
        </details>
      ))}
    </div>
  );
}
