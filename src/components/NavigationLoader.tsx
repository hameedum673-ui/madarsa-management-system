/**
 * رفتار والا مرحلہ (2026-12-12) — اوپر باریک پٹی (اسکول نظام جیسی)
 * پہلے یہ جزو ہر کلک/بیک پر پوری اسکرین کا ذکر والا پردہ دکھاتا تھا۔
 * پردہ خود اضافی وقت نہیں لیتا تھا، مگر اسکرین ڈھکی رہنے سے انتظار
 * بہت لمبا محسوس ہوتا تھا۔ اب صرف اوپر ایک باریک سنہری پٹی چلتی ہے،
 * پرانا صفحہ سامنے رہتا ہے، نیا صفحہ آتے ہی پٹی غائب ہو جاتی ہے۔
 * صفحہ کسی وجہ سے نہ کھلے تو پٹی 15 سیکنڈ بعد خود غائب — پھنسے گی نہیں۔
 * (ذکر والی اسکرین اب صرف اس وقت آتی ہے جب صفحہ واقعی دیر لگائے —
 * وہ سرور والی loading.tsx ہے۔)
 */
"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** اگر صفحہ نہ کھلے تو پٹی خودبخود اتنی دیر بعد غائب ہو جائے */
const MAX_SHOW_MS = 15000;

function NavigationLoaderInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearTimer() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function hideNow() {
    clearTimer();
    visibleRef.current = false;
    setVisible(false);
  }

  function show() {
    clearTimer();
    visibleRef.current = true;
    setVisible(true);
    timerRef.current = setTimeout(hideNow, MAX_SHOW_MS);
  }

  // نیا صفحہ کھل جائے (پتہ یا فلٹر بدلے) تو پٹی فوراً غائب ہو جائے
  useEffect(() => {
    if (!visibleRef.current) return;
    hideNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, search]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      const el = (e.target as HTMLElement | null)?.closest?.("a");
      if (!el) return;
      const href = el.getAttribute("href");
      // صرف سسٹم کے اندر والے لنک — بیرونی لنک نہیں
      if (!href || !href.startsWith("/") || href.startsWith("//")) return;
      // نئے ٹیب میں کھلنے والا یا ڈاؤن لوڈ والا لنک — صفحہ نہیں بدلتا
      if (el.getAttribute("target") === "_blank") return;
      if (el.hasAttribute("download")) return;
      // صرف # والا لنک — صفحہ نہیں بدلتا
      if (href.startsWith("#")) return;
      // ایک ہی پتے پر کلک — نیا صفحہ نہیں کھلے گا
      const current = window.location.pathname + window.location.search;
      if (href === current) return;
      show();
    }
    function onPopState() {
      // براؤزر کا بیک/فارورڈ بٹن
      show();
    }
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
      clearTimer();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;
  return <div className="nav-progress" aria-hidden="true" />;
}

export default function NavigationLoader() {
  return (
    <Suspense>
      <NavigationLoaderInner />
    </Suspense>
  );
}
