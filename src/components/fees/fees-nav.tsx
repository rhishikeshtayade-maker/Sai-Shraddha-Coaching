"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const FEE_TABS = [
  { href: "/admin/fees", label: "Overview", exact: true },
  { href: "/admin/fees/structures", label: "Fee Structures" },
  { href: "/admin/fees/students", label: "Student Fees" },
  { href: "/admin/fees/payments", label: "Payments" },
  { href: "/admin/fees/receipts", label: "Receipts" },
  { href: "/admin/fees/reports", label: "Reports" },
  { href: "/admin/fees/settings", label: "Settings" },
];

export function FeesNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Fees and payments sections"
      className="flex flex-nowrap overflow-x-auto gap-2 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0"
    >
      {FEE_TABS.map((tab) => {
        const active = tab.exact
          ? pathname === tab.href
          : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              active
                ? "bg-forest text-white border-forest"
                : "bg-surface text-foreground-secondary border-border hover:bg-surface-muted"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
