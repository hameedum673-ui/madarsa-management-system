/**
 * خودکار فلٹر فارم (کلائنٹ) — 13-12-2026
 * جماعت/شعبہ/مہینہ/تاریخ چنتے ہی نتیجہ خود آ جاتا ہے، "دکھائیں"
 * بٹن دبانا نہیں پڑتا (اسکول نظام جیسا)۔ تلاش میں لکھنے پر لکھنا
 * رکنے کے آدھے سیکنڈ بعد نتیجہ آتا ہے۔
 */
"use client";

import { useRef, type FormEvent, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

export default function AutoFilterForm({
  className,
  action,
  children,
}: {
  className?: string;
  action?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function submit(form: HTMLFormElement) {
    const params = new URLSearchParams();
    new FormData(form).forEach((value, key) => {
      params.set(key, String(value));
    });
    const target = action ?? pathname;
    const qs = params.toString();
    router.push(qs ? `${target}?${qs}` : target, { scroll: false });
  }

  function handleChange(e: FormEvent<HTMLFormElement>) {
    const target = e.target as HTMLElement;
    const form = e.currentTarget;
    const isText =
      target instanceof HTMLInputElement &&
      (target.type === "text" || target.type === "search");
    if (timer.current) clearTimeout(timer.current);
    if (isText) {
      timer.current = setTimeout(() => submit(form), 600);
    } else {
      submit(form);
    }
  }

  return (
    <form
      className={className}
      method="get"
      action={action}
      onChange={handleChange}
      onSubmit={(e) => {
        // پرنٹ والا بٹن (formAction) اپنا راستہ خود لے — روکیں نہیں
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        if (submitter?.hasAttribute("formaction")) return;
        e.preventDefault();
        submit(e.currentTarget);
      }}
    >
      {children}
    </form>
  );
}
