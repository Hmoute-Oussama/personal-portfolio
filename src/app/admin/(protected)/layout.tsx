import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AdminLogoutButton } from "@/components/admin-logout-button";
import { isAdmin } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({ children }: { children: ReactNode }) {
  if (!(await isAdmin())) redirect("/admin/login");

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="admin-header-inner">
          <Link href="/admin" className="admin-brand">Portfolio admin</Link>
          <nav className="admin-nav" aria-label="Administration">
            <Link href="/admin">Overview</Link>
            <Link href="/">View site ↗</Link>
            <AdminLogoutButton />
          </nav>
        </div>
      </header>
      <main className="admin-main">{children}</main>
    </div>
  );
}
