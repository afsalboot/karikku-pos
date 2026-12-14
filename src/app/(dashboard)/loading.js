import { cx, pageStack, skeleton } from "@/components/ui/kit";

// Shown while a section's page loads: a skeleton of the usual page shape
// (title, stat cards, toolbar, list), never a spinner.
export default function Loading() {
  return (
    <div className={pageStack} role="status" aria-label="Loading">
      <div className="grid gap-2">
        <span className={cx(skeleton, "h-8 w-48 md:h-9")} />
        <span className={cx(skeleton, "h-4 w-72 max-w-full")} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cx(skeleton, "h-24 rounded-[18px]")} />
        ))}
      </div>
      <span className={cx(skeleton, "h-12 rounded-card")} />
      <div className="grid gap-2.5">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={cx(skeleton, "h-14")} />
        ))}
      </div>
    </div>
  );
}
