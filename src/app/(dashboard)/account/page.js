import Link from "next/link";
import { ChevronRight, KeyRound, LifeBuoy, ShieldCheck, UserRound, Users } from "lucide-react";
import { requirePageUser } from "@/lib/page-auth";
import { badge, card, cx, sectionTitle } from "@/components/ui/kit";
import { PageHeading } from "@/components/ui/shared";
import PrinterCard from "@/components/printer-card";

const initials = (name) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

export default async function AccountPage() {
  const user = await requirePageUser("/account");
  const admin = user.role === "ADMIN";
  const role = admin ? "Administrator" : user.roleName || "Staff";
  return (
    <div className="flex min-w-0 max-w-3xl flex-col gap-4">
      <PageHeading title="Your account" description="How you're signed in to this shop" />
      <section className={cx(card, "flex flex-col gap-4 p-5 md:p-6")}>
        <div className="flex items-center gap-4">
          <span className="grid size-16 shrink-0 place-items-center rounded-full bg-brand font-display text-[24px] font-semibold text-on-brand" aria-hidden="true">
            {initials(user.name)}
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-display text-[22px] font-semibold leading-tight">{user.name}</h2>
            <p className="text-[14px] text-fg-2">@{user.username}</p>
            <span className={cx(badge(admin ? "brand" : "neutral"), "mt-1.5")}>{role}</span>
          </div>
        </div>
        <dl className="overflow-hidden rounded-card border border-line">
          {[
            [UserRound, "Name", user.name],
            [KeyRound, "Username", `@${user.username}`],
            [ShieldCheck, "Role", role],
          ].map(([Icon, term, value]) => (
            <div key={term} className="flex min-h-13 items-center gap-3 border-b border-line-soft px-4 py-2.5 last:border-b-0">
              <Icon size={18} className="shrink-0 text-fg-2" aria-hidden="true" />
              <dt className="flex-1 text-[14px] text-fg-2">{term}</dt>
              <dd className="min-w-0 break-words text-right text-[14px] font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-[13px] leading-relaxed text-fg-2">
          Your shop administrator manages names, passwords and access in Users and roles.
          Updating a staff account signs it out everywhere.
        </p>
      </section>
      {admin && (
        <Link href="/users" className={cx(card, "flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2")}>
          <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand-ink" aria-hidden="true">
            <Users size={19} />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-[15px] font-semibold">Users and roles</b>
            <small className="block text-[12px] text-fg-2">Add staff, reset passwords, change access</small>
          </span>
          <ChevronRight size={18} className="text-fg-2" aria-hidden="true" />
        </Link>
      )}
      <PrinterCard />
      <section className={cx(card, "flex gap-3 p-5")}>
        <LifeBuoy size={20} className="mt-0.5 shrink-0 text-fg-2" aria-hidden="true" />
        <div>
          <h2 className={cx(sectionTitle, "text-[16px]")}>Forgot your password?</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-fg-2">
            Ask your shop administrator to reset it. To sign out, open the profile menu and choose Log out.
          </p>
        </div>
      </section>
    </div>
  );
}
