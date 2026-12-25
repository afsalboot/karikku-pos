"use client";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { DayClosingIcon } from "@/components/ui/nav-icons";
import { cx } from "@/components/ui/kit";
import { useLive, useNow } from "@/hooks/useLive";
import { closingNote } from "@/lib/closing-time";

// From the closing time in Settings until the cash register is closed. The time
// comes with each check, so a tablet that stays open all week follows a change,
// and still shows this when the connection is gone by then.
export default function ClosingReminder({ floating = true }) {
  const { data, clock } = useLive("/day-sessions?view=closing", { fast: 60000, slow: 120000 });
  const now = useNow() + clock;
  const note = data ? closingNote(data, now) : "";
  return (
    <div role="status" className={floating ? "contents" : "min-w-0"}>
      {note && (
        <Link
          href="/day-closing"
          className={cx("closing-reminder flex min-h-14 max-w-[calc(100vw-24px)] items-center gap-2.5 rounded-[18px] bg-accent py-2 pl-3.5 pr-2.5 text-on-accent hover:text-on-accent hover:brightness-105", floating && "closing-floating fixed z-30 shadow-pop animate-fade-in")}
        >
          <DayClosingIcon size={22} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 leading-tight">
            <b className="block text-[14px] font-bold">Close the cash register</b>
            <span className="block text-[12.5px]">{note}</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" className="shrink-0" />
        </Link>
      )}
    </div>
  );
}
