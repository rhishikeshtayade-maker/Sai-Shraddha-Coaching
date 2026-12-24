import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("PWA manifest, icons, service worker, and CSP config are present and safe", () => {
  const manifestSrc = fs.readFileSync(
    path.resolve("src/app/manifest.ts"),
    "utf8"
  );
  assert.match(manifestSrc, /name:\s*"Sai Shraddha Coaching"/);
  assert.match(manifestSrc, /short_name:\s*"Sai Shraddha"/);
  assert.match(manifestSrc, /display:\s*"standalone"/);
  assert.match(manifestSrc, /start_url:\s*"\/login"/);
  assert.match(manifestSrc, /background_color:\s*"#faf9f6"/);
  assert.match(manifestSrc, /theme_color:\s*"#1b4332"/);

  for (const icon of [
    "public/icons/icon-192.png",
    "public/icons/icon-512.png",
    "public/icons/apple-touch-icon.png",
  ]) {
    const stat = fs.statSync(path.resolve(icon));
    assert.ok(stat.size > 1000, `${icon} should be a non-empty PNG`);
  }

  const swSrc = fs.readFileSync(path.resolve("public/sw.js"), "utf8");
  assert.match(swSrc, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(swSrc, /url\.pathname\.startsWith\("\/auth\/"\)/);
  assert.match(swSrc, /url\.origin !== self\.location\.origin/);
  assert.match(swSrc, /request\.headers\.has\("next-action"\)/);
  assert.match(swSrc, /request\.mode === "navigate"/);

  const nextConfig = fs.readFileSync(path.resolve("next.config.ts"), "utf8");
  assert.match(nextConfig, /worker-src 'self'/);
  assert.match(nextConfig, /manifest-src 'self'/);
  assert.match(nextConfig, /Service-Worker-Allowed/);
});

test("Root layout registers service worker and defines viewport and appleWebApp metadata", () => {
  const layoutSrc = fs.readFileSync(path.resolve("src/app/layout.tsx"), "utf8");
  assert.match(layoutSrc, /export const viewport: Viewport/);
  assert.match(layoutSrc, /themeColor:\s*"#1b4332"/);
  assert.match(layoutSrc, /appleWebApp:/);
  assert.match(layoutSrc, /ServiceWorkerRegister/);
});

test("Student and Teacher mobile navigation bars include required tabs, safe-area padding, and InstallAppBanner", () => {
  const studentShell = fs.readFileSync(
    path.resolve("src/components/student/student-shell.tsx"),
    "utf8"
  );
  assert.match(studentShell, /lg:hidden fixed bottom-0/);
  assert.match(studentShell, /pb-24 lg:pb-8/);
  assert.match(studentShell, /safe-area-inset-bottom/);
  assert.match(studentShell, /NotificationBell/);
  assert.equal(
    (studentShell.match(/<NotificationBell/g) ?? []).length,
    1,
    "StudentShell should mount exactly one NotificationBell"
  );
  assert.match(studentShell, /InstallAppBanner/);
  assert.match(studentShell, /"\/student\/dashboard"/);
  assert.match(studentShell, /"\/student\/attendance"/);
  assert.match(studentShell, /"\/student\/tests"/);
  assert.match(studentShell, /"\/student\/fees"/);
  assert.match(studentShell, /"\/student\/profile"/);

  const teacherNav = fs.readFileSync(
    path.resolve("src/components/teacher/teacher-mobile-nav.tsx"),
    "utf8"
  );
  assert.match(teacherNav, /lg:hidden fixed bottom-0/);
  assert.match(teacherNav, /safe-area-inset-bottom/);
  assert.match(teacherNav, /\/teacher\/dashboard/);
  assert.match(teacherNav, /\/teacher\/tests/);

  const teacherShell = fs.readFileSync(
    path.resolve("src/components/teacher/teacher-shell.tsx"),
    "utf8"
  );
  assert.match(teacherShell, /pb-24 lg:pb-8/);
  assert.match(teacherShell, /InstallAppBanner/);
  assert.match(teacherShell, /TeacherMobileNav/);

  const teacherLayout = fs.readFileSync(
    path.resolve("src/app/teacher/layout.tsx"),
    "utf8"
  );
  assert.match(teacherLayout, /TeacherShell/);
});
