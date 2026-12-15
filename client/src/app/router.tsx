import { createBrowserRouter } from 'react-router';
import { InvitePage, LoginPage, SetupPage } from '@/features/auth/pages';
import { PrivacyPage } from '@/features/auth/privacy-page';
import { AppShell } from './shell';
import { NotFound, RouteError } from './errors';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/setup', element: <SetupPage /> },
  { path: '/invite', element: <InvitePage /> },
  { path: '/privacy', element: <PrivacyPage /> },
  {
    element: <AppShell />,
    hydrateFallbackElement: <></>,
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, lazy: () => import('@/features/dashboard/dashboard-page') },
          { path: 'projects', lazy: () => import('@/features/projects/projects-page') },
          { path: 'projects/:key', lazy: () => import('@/features/projects/project-page') },
          { path: 'my-issues', lazy: () => import('@/features/issues/my-issues-page') },
          { path: 'issues/:key', lazy: () => import('@/features/issues/issue-page') },
          { path: 'boards', lazy: () => import('@/features/boards/board-page') },
          { path: 'backlog', lazy: () => import('@/features/sprints/backlog-page') },
          { path: 'sprints', lazy: () => import('@/features/sprints/sprints-page') },
          { path: 'sprints/:id', lazy: () => import('@/features/sprints/sprint-page') },
          { path: 'calendar', lazy: () => import('@/features/calendar/calendar-page') },
          { path: 'reports', lazy: () => import('@/features/reports/reports-page') },
          { path: 'time', lazy: () => import('@/features/worklogs/time-page') },
          { path: 'notifications', lazy: () => import('@/features/notifications/notifications-page') },
          { path: 'activity', lazy: () => import('@/features/activity/activity-page') },
          { path: 'trash', lazy: () => import('@/features/trash/trash-page') },
          { path: 'settings', lazy: () => import('@/features/settings/settings-page') },
          { path: 'storage', lazy: () => import('@/features/storage/storage-page') },
          { path: 'backups', lazy: () => import('@/features/backups/backups-page') },
          { path: 'team', lazy: () => import('@/features/team/page') },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);
