import { createBrowserRouter, Navigate } from 'react-router';
import { InvitePage, LoginPage, SetupPage } from '@/features/auth/pages';
import { AppShell } from './shell';
import { NotFound, RouteError } from './errors';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/setup', element: <SetupPage /> },
  { path: '/invite', element: <InvitePage /> },
  {
    element: <AppShell />,
    hydrateFallbackElement: <></>,
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <Navigate to="/team" replace /> },
          { path: 'projects', lazy: () => import('@/features/projects/projects-page') },
          { path: 'projects/:key', lazy: () => import('@/features/projects/project-page') },
          { path: 'my-issues', lazy: () => import('@/features/issues/my-issues-page') },
          { path: 'issues/:key', lazy: () => import('@/features/issues/issue-page') },
          { path: 'boards', lazy: () => import('@/features/boards/board-page') },
          { path: 'backlog', lazy: () => import('@/features/sprints/backlog-page') },
          { path: 'sprints', lazy: () => import('@/features/sprints/sprints-page') },
          { path: 'sprints/:id', lazy: () => import('@/features/sprints/sprint-page') },
          { path: 'team', lazy: () => import('@/features/team/page') },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);
