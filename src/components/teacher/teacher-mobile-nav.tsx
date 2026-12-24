"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileSpreadsheet, GraduationCap, LayoutDashboard } from "lucide-react";

const TEACHER_MOBILE_NAV = [
  {
    href: "/teacher/dashboard",
    label: "Home",
    icon: LayoutDashboard,
    match: (path: string) => path === "/teacher/dashboard",
  },
  {
    href: "/teacher/dashboard#batches",
    label: "Batches",
    icon: GraduationCap,
    match: (path: string) => path.startsWith("/teacher/batches"),
  },
  {
    href: "/teacher/tests",
    label: "Tests",
    icon: FileSpreadsheet,
    match: (path: string) => path.startsWith("/teacher/tests"),
  },
];

export function TeacherMobileNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobile teacher navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-border pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_6px_rgba(27,67,50,0.06)]"
    >
      <div className="h-16 px-2 grid grid-cols-3 items-center">
        {TEACHER_MOBILE_NAV.map((item) => {
          const isActive = item.match(pathname);
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                isActive ? "text-forest" : "text-foreground-muted hover:text-foreground"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
