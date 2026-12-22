"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useState } from "react";
import {
  LayoutDashboard,
  Trophy,
  Target,
  CheckSquare,
  FileText,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { logout } from "@/app/actions/auth";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/competitions", label: "Tipps", icon: Trophy },
  { href: "/darts", label: "Darts", icon: Target, badge: true },
];

const adminNavItems = [
  { href: "/tasks", label: "Aufgaben", icon: CheckSquare },
  { href: "/notes", label: "Notizen", icon: FileText },
];

const adminOnlyItems = [
  { href: "/admin/users", label: "Benutzer", icon: Users },
  { href: "/admin/participants", label: "Spieler & Teams", icon: Trophy },
  { href: "/admin/competitions", label: "Wettbewerbe", icon: Settings },
  { href: "/admin/darts", label: "Darts-Liga", icon: Target },
];

interface SidebarProps {
  pendingChallenges?: number;
}

export function Sidebar({ pendingChallenges = 0 }: SidebarProps) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === "ADMIN";
  const [menu, setMenu] = useState({ pathname, open: false });
  if (menu.pathname !== pathname) setMenu({ pathname, open: false });
  const open = menu.open;

  const initials = session?.user?.name
    ? session.user.name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "?";

  const navContent = (
    <>
      <nav className="flex-1 space-y-1">
        {navItems.map(({ href, label, icon: Icon, badge }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              pathname === href || pathname.startsWith(href + "/")
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
            {badge && pendingChallenges > 0 && (
              <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-semibold text-destructive-foreground leading-none">
                {pendingChallenges > 9 ? "9+" : pendingChallenges}
              </span>
            )}
          </Link>
        ))}

        {isAdmin && (
          <>
            <Separator className="my-2" />
            <p className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Persönlich
            </p>
            {adminNavItems.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  pathname === href || pathname.startsWith(href + "/")
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </Link>
            ))}

            <Separator className="my-2" />
            <p className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Admin
            </p>
            {adminOnlyItems.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  pathname === href || pathname.startsWith(href + "/")
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </Link>
            ))}
          </>
        )}
      </nav>

      <Separator className="my-3" />
      <div className="flex items-center gap-3 px-2">
        <Avatar className="h-8 w-8">
          <AvatarFallback className="text-xs">{initials}</AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <p className="truncate text-sm font-medium leading-none">
            {session?.user?.name ?? session?.user?.email}
          </p>
          <p className="truncate text-xs text-muted-foreground mt-0.5">
            {isAdmin ? "Admin" : "Mitglied"}
          </p>
        </div>
        <form action={logout}>
          <Button variant="ghost" size="icon" type="submit" title="Abmelden">
            <LogOut className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-40 flex h-14 items-center justify-between border-b bg-card px-4">
        <span className="text-base font-bold tracking-tight">Bierdeckel</span>
        <button
          onClick={() => setMenu({ pathname, open: !open })}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"
          aria-label="Menü öffnen"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          {!open && pendingChallenges > 0 && (
            <span className="absolute top-2 right-3 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground leading-none">
              {pendingChallenges > 9 ? "9+" : pendingChallenges}
            </span>
          )}
        </button>
      </div>

      {/* Mobile overlay backdrop */}
      {open && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-black/40"
          onClick={() => setMenu({ pathname, open: false })}
        />
      )}

      {/* Mobile slide-in drawer */}
      <aside
        className={cn(
          "md:hidden fixed top-14 left-0 bottom-0 z-40 flex w-56 flex-col border-r bg-card px-3 py-4 transition-transform duration-200",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {navContent}
      </aside>

      {/* Desktop permanent sidebar */}
      <aside className="hidden md:flex h-screen w-56 flex-col border-r bg-card px-3 py-4 shrink-0">
        <div className="mb-6 px-2">
          <span className="text-lg font-bold tracking-tight">Bierdeckel</span>
        </div>
        {navContent}
      </aside>
    </>
  );
}
