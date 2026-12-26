import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  BookOpenCheck,
  FileText,
  Layers,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Star,
} from "lucide-react";

import { Logo, LogoMark } from "@/components/logo";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

const items = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Previous Year Papers", url: "/papers", icon: FileText },
  { title: "Important Topics", url: "/topics", icon: Star },
  { title: "Study Guide", url: "/study-guide", icon: BookOpenCheck },
  { title: "AI Chat", url: "/chat", icon: MessageSquare },
  { title: "Quiz", url: "/quiz", icon: ListChecks },
  { title: "Flashcards", url: "/flashcards", icon: Layers },
  { title: "Progress", url: "/progress", icon: BarChart3 },
] as const;

export function AppSidebar() {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const currentPath = useRouterState({ select: (router) => router.location.pathname });

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-3 py-4">
        {collapsed ? <LogoMark className="h-8 w-8" /> : <Logo />}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Study tools</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton
                    asChild
                    isActive={currentPath === item.url}
                    tooltip={item.title}
                    className="group/nav h-10 rounded-lg font-medium transition-[color,background-color,transform] duration-150 data-[active=true]:bg-primary data-[active=true]:text-primary-foreground data-[active=true]:shadow-sm data-[active=true]:ring-1 data-[active=true]:ring-highlight/30"
                  >
                    <Link to={item.url} onClick={() => setOpenMobile(false)}>
                      <item.icon className="h-4 w-4 transition-transform duration-150 group-hover/nav:scale-110" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
