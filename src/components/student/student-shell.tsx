"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  GraduationCap,
  User,
  ClipboardCheck,
  FileSpreadsheet,
  IndianRupee,
  Menu,
  X,
  LogOut,
} from "lucide-react";
import { signOutAction } from "@/lib/auth/actions";
import { StudentAvatar } from "@/components/student/student-avatar";
import { InstituteLogo } from "@/components/brand/institute-logo";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { InstallAppBanner } from "@/components/pwa/install-app-banner";
import type { Institute } from "@/types/database";

interface StudentShellProps {
  studentName: string;
  studentCode?: string | null;
  photoUrl?: string | null;
  email: string;
  institute: Institute;
  children: React.ReactNode;
}

const STUDENT_NAV_ITEMS = [
  {
    href: "/student/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
  },
  {
    href: "/student/batches",
    label: "My Batches",
    icon: GraduationCap,
  },
  {
    href: "/student/attendance",
    label: "Attendance",
    icon: ClipboardCheck,
  },
  {
    href: "/student/tests",
    label: "Tests & Results",
    icon: FileSpreadsheet,
  },
  {
    href: "/student/fees",
    label: "Fees & Receipts",
    icon: IndianRupee,
  },
  {
    href: "/student/profile",
    label: "My Profile",
    icon: User,
  },
];

export function StudentShell({
  studentName,
  studentCode,
  photoUrl,
  email,
  institute,
  children,
}: StudentShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-forest text-white">
      {/* Sai Shraddha Coaching Branding — Student Portal */}
      <div className="px-4 py-5 border-b border-white/15">
        <Link
          href="/student/dashboard"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-3"
        >
          <InstituteLogo size="sm" className="border-white/30" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-white tracking-tight truncate">
              Sai Shraddha Coaching
            </p>
            <p className="text-[11px] text-white/75 truncate">
              Student Portal
            </p>
          </div>
        </Link>
        <p className="text-[11px] text-white/65 truncate mt-3 px-0.5">
          {institute.name} • AY {institute.academic_year}
        </p>
      </div>

      {/* Navigation */}
      <nav
        aria-label="Student portal navigation"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-1"
      >
        {STUDENT_NAV_ITEMS.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              aria-current={isActive ? "page" : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? "bg-white text-forest shadow-xs"
                  : "text-white/85 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Student Footer & Sign Out */}
      <div className="p-3 border-t border-white/15 bg-black/10">
        <div className="flex items-center gap-2.5 px-1.5 py-1.5">
          <StudentAvatar name={studentName} photoUrl={photoUrl} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">
              {studentName}
            </p>
            <p className="text-[11px] text-white/70 truncate">
              {studentCode || email}
            </p>
          </div>
        </div>
        <form action={signOutAction} className="mt-2.5">
          <button
            type="submit"
            className="w-full flex items-center justify-center gap-2 h-9 px-3 rounded-lg text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-background">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-foreground/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full shadow-xl z-10 flex flex-col">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3 h-8 w-8 inline-flex items-center justify-center rounded-md text-white/80 hover:text-white hover:bg-white/10 cursor-pointer z-20"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content + Single Unified Top Header Bar */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-forest text-white border-b border-white/15 px-4 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10 cursor-pointer shrink-0"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="lg:hidden text-sm font-bold text-white truncate">
              Sai Shraddha Coaching
            </span>
            <span className="hidden lg:inline text-xs text-white/80 truncate">
              {institute.name} • Academic Year {institute.academic_year}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <NotificationBell inverted />
            <div className="lg:hidden">
              <StudentAvatar name={studentName} photoUrl={photoUrl} size="sm" />
            </div>
          </div>
        </header>
        <main className="flex-1 min-w-0 pb-24 lg:pb-8">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <InstallAppBanner />
            {children}
          </div>
        </main>
      </div>

      {/* Mobile & Tablet Bottom Navigation */}
      <nav
        aria-label="Mobile student navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-border pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_6px_rgba(27,67,50,0.06)]"
      >
        <div className="h-16 px-1 grid grid-cols-5 items-center">
          {[
            { href: "/student/dashboard", label: "Home", icon: LayoutDashboard },
            { href: "/student/attendance", label: "Attendance", icon: ClipboardCheck },
            { href: "/student/tests", label: "Tests", icon: FileSpreadsheet },
            { href: "/student/fees", label: "Fees", icon: IndianRupee },
            { href: "/student/profile", label: "Profile", icon: User },
          ].map((item) => {
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-[10px] font-medium transition-colors ${
                  isActive
                    ? "text-forest"
                    : "text-foreground-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
