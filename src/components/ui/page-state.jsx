import Link from "next/link";
import { btn, eyebrow } from "@/components/ui/kit";

export default function PageState({ code, title, children, action }) {
  return (
    <main className="grid min-h-[65vh] place-items-center bg-bg px-4 py-12">
      <section
        className="w-full max-w-lg rounded-[20px] border border-line bg-surface p-7 shadow-pop sm:p-9"
        aria-labelledby="state-title"
      >
        <p className={eyebrow}>Karikku POS {code && ` / ${code}`}</p>
        <h1 id="state-title" className="mt-3 font-display text-[26px] font-semibold leading-tight">
          {title}
        </h1>
        <div className="mt-3 space-y-2 text-[15px] leading-relaxed text-fg-2">
          {children}
        </div>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          {action}
          <Link className={btn("secondary")} href="/">
            Return to workspace
          </Link>
        </div>
      </section>
    </main>
  );
}
