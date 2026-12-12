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
          { path: 'team', lazy: () => import('@/features/team/page') },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);
