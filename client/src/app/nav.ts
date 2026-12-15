import {
  Activity,
  Archive,
  BarChart3,
  Bell,
  CalendarDays,
  CircleUser,
  Clock,
  Database,
  FolderKanban,
  Gauge,
  Inbox,
  Kanban,
  Repeat,
  Settings,
  Trash2,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  ownerOnly?: boolean;
}

export const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Dashboard', icon: Gauge },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/my-issues', label: 'My issues', icon: CircleUser },
      { to: '/boards', label: 'Board', icon: Kanban },
      { to: '/backlog', label: 'Backlog', icon: Inbox },
      { to: '/sprints', label: 'Sprints', icon: Repeat },
      { to: '/calendar', label: 'Calendar', icon: CalendarDays },
    ],
  },
  {
    label: 'Collaboration',
    items: [
      { to: '/team', label: 'Team', icon: Users },
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/activity', label: 'Activity', icon: Activity },
    ],
  },
  {
    label: 'Analytics',
    items: [
      { to: '/reports', label: 'Reports', icon: BarChart3 },
      { to: '/time', label: 'Time tracking', icon: Clock },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/trash', label: 'Trash', icon: Trash2 },
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/storage', label: 'Storage', icon: Database, ownerOnly: true },
      { to: '/backups', label: 'Backups', icon: Archive, ownerOnly: true },
    ],
  },
];
