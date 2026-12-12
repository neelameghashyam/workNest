import {
  addDays,
  API_PREFIX,
  type CalendarItem,
  type CsvReport,
  type PersonalDashboard,
  type ReportsBundle,
  type TeamDashboard,
  type TimeReport,
} from '@worknest/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, toQuery } from '@/lib/api';
import { poll } from '@/lib/query';

export const usePersonalDashboard = (enabled: boolean) =>
  useQuery({
    queryKey: ['dashboard', 'personal'],
    queryFn: () => api.get<PersonalDashboard>('/dashboard/personal'),
    refetchInterval: poll,
    enabled,
  });
export const useTeamDashboard = (enabled: boolean) =>
  useQuery({
    queryKey: ['dashboard', 'team'],
    queryFn: () => api.get<TeamDashboard>('/dashboard/team'),
    refetchInterval: poll,
    enabled,
  });

export interface Range {
  from: string;
  to: string;
  projectId?: string | undefined;
}
export const useCalendar = (range: Range) =>
  useQuery({
    queryKey: ['calendar', range],
    queryFn: () => api.get<CalendarItem[]>('/calendar', { ...range }),
    placeholderData: keepPreviousData,
  });
export const useReports = (range: Range) =>
  useQuery({
    queryKey: ['reports', range],
    queryFn: () => api.get<ReportsBundle>('/reports', { ...range }),
    placeholderData: keepPreviousData,
  });
export const useTimeReport = (range: Range & { memberId?: string | undefined }) =>
  useQuery({
    queryKey: ['reports', 'time', range],
    queryFn: () => api.get<TimeReport>('/reports/time', { ...range }),
    placeholderData: keepPreviousData,
  });

export const csvHref = (report: CsvReport, range: Range) =>
  `${API_PREFIX}/reports/export.csv${toQuery({ report, ...range })}`;

export const PERIODS = [
  { value: '28', label: 'Last 4 weeks' },
  { value: '56', label: 'Last 8 weeks' },
  { value: '91', label: 'Last 3 months' },
  { value: '182', label: 'Last 6 months' },
  { value: '365', label: 'Last 12 months' },
] as const;
export const periodRange = (days: string, today: string) => ({
  from: addDays(today, 1 - Number(days)),
  to: today,
});
