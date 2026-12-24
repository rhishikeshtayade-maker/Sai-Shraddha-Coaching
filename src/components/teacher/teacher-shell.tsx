"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileSpreadsheet, LayoutDashboard, LogOut } from "lucide-react";
import { signOutAction } from "@/lib/auth/actions";
import { InstituteLogo } from "@/components/brand/institute-logo";
import { InstallAppBanner } from "@/components/pwa/install-app-banner";
import { TeacherMobileNav } from "@/components/teacher/teacher-mobile-nav";

interface TeacherShellProps {
  children: React.ReactNode;
}

const TEACHER_TOP_NAV = [
  {
    href: "/teacher/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    match: (path: string) =>
      path === "/teacher/dashboard" || path.startsWith("/teacher/batches"),
  },
  {
    href: "/teacher/tests",
    label: "Tests",
    icon: FileSpreadsheet,
    match: (path: string) => path.startsWith("/teacher/tests"),
  },
];

export function TeacherShell({ children }: TeacherShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Unified Forest Green Top Header */}
      <header className="sticky top-0 z-30 bg-forest text-white border-b border-white/15">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link
            href="/teacher/dashboard"
            className="flex items-center gap-2.5 min-w-0"
          >
            <InstituteLogo size="sm" className="border-white/30" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white tracking-tight truncate">
                Sai Shraddha Coaching
              </p>
              <p className="text-[11px] text-white/75 truncate">
                Teacher Portal
              </p>
            </div>
          </Link>

          <nav
            aria-label="Teacher desktop navigation"
            className="flex items-center gap-2 shrink-0"
          >
            <div className="hidden lg:flex items-center gap-1.5">
              {TEACHER_TOP_NAV.map((item) => {
                const isActive = item.match(pathname);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold transition-colors ${
                      isActive
                        ? "bg-white text-forest shadow-xs"
                        : "text-white/85 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>

            <form action={signOutAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 transition-colors cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </form>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-24 lg:pb-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6">
          <div className="lg:hidden mb-4">
            <InstallAppBanner />
          </div>
          {children}
        </div>
      </main>

      {/* Mobile & Tablet Bottom Navigation */}
      <TeacherMobileNav />
    </div>
  );
}
