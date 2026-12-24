"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  Menu,
  X,
  LogOut,
  GraduationCap,
  Users,
  Layers,
  ClipboardCheck,
  FileSpreadsheet,
  IndianRupee,
  BarChart3,
} from "lucide-react";
import { signOutAction } from "@/lib/auth/actions";
import { InstituteLogo } from "@/components/brand/institute-logo";
import type { Institute, Profile } from "@/types/database";

interface AppShellProps {
  profile: Profile;
  institute: Institute;
  children: React.ReactNode;
}

const ACTIVE_NAV_ITEMS = [
  {
    href: "/admin/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
  },
  {
    href: "/students",
    label: "Students",
    icon: Users,
  },
  {
    href: "/admin/classes",
    label: "Classes",
    icon: Layers,
  },
  {
    href: "/batches",
    label: "Batches",
    icon: GraduationCap,
  },
  {
    href: "/admin/attendance",
    label: "Attendance",
    icon: ClipboardCheck,
  },
  {
    href: "/admin/tests",
    label: "Tests & Results",
    icon: FileSpreadsheet,
  },
  {
    href: "/admin/fees",
    label: "Fees & Payments",
    icon: IndianRupee,
  },
  {
    href: "/admin/fees/reports",
    label: "Reports",
    icon: BarChart3,
  },
  {
    href: "/settings/institute",
    label: "Institute Profile",
    icon: Building2,
  },
];

const MOBILE_BOTTOM_NAV_ITEMS = [
  {
    href: "/admin/dashboard",
    label: "Home",
    icon: LayoutDashboard,
  },
  {
    href: "/students",
    label: "Students",
    icon: Users,
  },
  {
    href: "/admin/attendance",
    label: "Attendance",
    icon: ClipboardCheck,
  },
];

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/admin/fees") {
    return (
      pathname === "/admin/fees" ||
      (pathname.startsWith("/admin/fees/") &&
        !pathname.startsWith("/admin/fees/reports"))
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim() || "T";
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AppShell({ profile, institute, children }: AppShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const initials = getInitials(profile.full_name, profile.email);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-surface border-r border-border">
      {/* Brand + Institute Header */}
      <div className="px-4 py-4 border-b border-border">
        <Link href="/admin/dashboard" className="flex items-center gap-2.5">
          <InstituteLogo size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground tracking-tight truncate">
              {institute.name}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-[11px] text-foreground-muted">
                AY {institute.academic_year}
              </span>
              <span className="text-border-strong">•</span>
              <span className="text-[11px] font-medium text-gold">Admin</span>
            </div>
          </div>
        </Link>
      </div>

      {/* Navigation */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted mb-2">
            Workspace
          </p>
          {ACTIVE_NAV_ITEMS.map((item) => {
            const isActive = isNavItemActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-forest text-white shadow-xs"
                    : "text-foreground-secondary hover:bg-surface-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* User Footer */}
      <div className="p-3 border-t border-border bg-surface-muted/40">
        <div className="flex items-center gap-2.5 px-1.5 py-1.5">
          <div className="h-8 w-8 rounded-full bg-sage-soft border border-sage-border text-forest text-xs font-bold flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-foreground truncate">
              {profile.full_name || "Institute Admin"}
            </p>
            <p className="text-[11px] text-foreground-muted truncate">
              {profile.email}
            </p>
          </div>
        </div>
        <form action={signOutAction} className="mt-2">
          <button
            type="submit"
            className="w-full flex items-center justify-center gap-2 h-8 px-3 rounded-md text-xs font-medium text-foreground-secondary hover:text-danger hover:bg-danger-soft border border-border bg-surface transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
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

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-surface border-b border-border px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-border text-foreground hover:bg-surface-muted cursor-pointer"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="text-sm font-bold text-foreground truncate">
            {institute.name}
          </span>
        </div>
        <div className="h-8 w-8 rounded-full bg-sage-soft border border-sage-border text-forest text-xs font-bold flex items-center justify-center shrink-0">
          {initials}
        </div>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-foreground/30 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full bg-surface shadow-xl z-10 flex flex-col">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3 h-8 w-8 inline-flex items-center justify-center rounded-md text-foreground-muted hover:text-foreground hover:bg-surface-muted cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-20 lg:pb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-border pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_6px_rgba(27,67,50,0.06)]"
      >
        <div className="h-16 px-2 grid grid-cols-4 items-center">
          {MOBILE_BOTTOM_NAV_ITEMS.map((item) => {
            const isActive = isNavItemActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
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
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-medium text-foreground-muted hover:text-foreground cursor-pointer"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
