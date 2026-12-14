"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { api } from "@/lib/client";
import { safeReturnPath } from "@/lib/navigation";
import { homePath } from "@/lib/permissions";
import ThemeToggle from "@/components/ui/theme-toggle";
import { Eye, EyeOff } from "lucide-react";
import { alert, btn, checkbox, control, cx, label } from "@/components/ui/kit";
export default function LoginPage() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const submitting = useRef(false);
  const [expired, setExpired] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        setExpired(
          new URLSearchParams(window.location.search).get("reason") ===
            "expired",
        ),
      0,
    );
    return () => window.clearTimeout(timer);
  }, []);
  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const user = await api("/auth/login", {
        method: "POST",
        body: {
          username: form.get("username"),
          password: form.get("password"),
          remember: form.get("remember") === "on",
        },
      });
      router.replace(
        safeReturnPath(
          new URLSearchParams(window.location.search).get("next"),
          homePath(user),
        ),
      );
      router.refresh();
    } catch (error) {
      submitting.current = false;
      setError(error.message);
      setPending(false);
    }
  }
  return (
    <main className="relative flex min-h-dvh flex-col bg-bg md:grid md:grid-cols-2">
      <aside
        className="flex flex-col gap-3.5 rounded-b-[28px] bg-rail in-data-[theme=dark]:bg-surface px-6 pb-7 pt-[calc(2.5rem+env(safe-area-inset-top))] text-white md:justify-between md:rounded-none md:p-11"
        aria-hidden="true"
      >
        <div className="flex items-center gap-3">
          <Image
            src="/logo.png"
            alt=""
            width={112}
            height={112}
            priority
            className="size-14 rounded-full object-contain md:size-13"
          />
          <span className="font-display text-[22px] font-semibold max-md:hidden">Karikku</span>
        </div>
        <div className="flex flex-col items-start gap-3.5">
          <span className="rounded-full bg-accent px-3 py-1.5 text-[12px] font-bold text-on-accent max-md:hidden">
            Counter POS
          </span>
          <p className="font-display text-[30px] font-semibold leading-[1.1] md:text-[44px]">
            Fresh juice in.
            <br />
            Clean books out.
          </p>
          <p className="text-[14px] text-rail-muted md:text-[15px]">
            <span className="md:hidden">Karikku counter POS</span>
            <span className="max-md:hidden">Billing, expenses and the cash register for the counter.</span>
          </p>
        </div>
        <span className="text-[13px] text-rail-muted/80 max-md:hidden">
          Need an account? Ask your shop admin.
        </span>
      </aside>
      <div className="absolute right-4 top-[calc(1rem+env(safe-area-inset-top))] z-10 md:right-6 md:top-[calc(1.5rem+env(safe-area-inset-top))] max-md:[&_button]:border-white/20 max-md:[&_button]:bg-white/10 max-md:[&_button]:text-rail-fg">
        <ThemeToggle />
      </div>
      <section className="flex flex-1 justify-center px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-6 md:items-center md:p-8">
        <form onSubmit={submit} className="flex w-full max-w-[380px] flex-col gap-4 md:gap-[18px]">
          <div>
            <h1 className="font-display text-[26px] font-semibold leading-tight md:text-[30px]">
              Sign in
            </h1>
            <p className="mt-1 text-[15px] text-fg-2 max-md:hidden">
              Use your staff username and password.
            </p>
          </div>
          {expired && (
            <p role="status" className={alert("warning")}>
              Your session ended, so you were signed out. Sign in again to
              continue. Items in an unfinished sale were not kept.
            </p>
          )}
          <label className={label}>
            Username
            <input
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
              maxLength={60}
              className={cx(control, "min-h-13")}
            />
          </label>
          <div className={label}>
            <label htmlFor="login-password">Password</label>
            <span className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                maxLength={72}
                className={cx(control, "min-h-13 pr-14")}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute right-1.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-[10px] text-fg-2 hover:bg-surface-3"
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
              </button>
            </span>
          </div>
          <label className="-my-1 flex min-h-11 cursor-pointer items-center gap-3 self-start text-[14px] font-medium text-fg">
            <input type="checkbox" name="remember" className={checkbox} />
            Keep me signed in
            <span className="sr-only">for 30 days on this device</span>
          </label>
          {error && (
            <p className={cx(alert("danger"), "animate-shake")} role="alert">
              {error}
            </p>
          )}
          <span className="flex-1 md:hidden" />
          <button className={cx(btn("primary", "lg"), "mt-1 min-h-14 text-[17px]")} disabled={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </button>
          <p className="text-center text-[13px] leading-relaxed text-fg-2 md:hidden">
            Need an account? Ask your shop admin.
          </p>
          <p className="text-[13px] leading-relaxed text-fg-2 max-md:text-center">
            Forgot your password? Your shop admin can reset it from Users and roles.
          </p>
        </form>
      </section>
    </main>
  );
}
