import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { emailKeys } from '@/features/email/api'
import type { Paginated } from '@/features/invoices/types'
import { recurringKeys } from '@/features/recurring/api'
import type { RecurringRun } from '@/features/recurring/types'
import { browserTimeZone } from '@/features/recurring/schedule'
import { api } from '@/lib/api'
import type { AppNotification, AutomationEvent, AutomationSettings, AutomationSettingsInput, AutomationStatus, ReviewItem } from './types'

export const automationKeys = {
  all: ['automations'] as const,
  settings: ['automations', 'settings'] as const,
  review: ['automations', 'review'] as const,
  history: (outcome: string, page: number) => ['automations', 'history', outcome, page] as const,
  status: ['automations', 'status'] as const,
  notifications: ['notifications'] as const,
}

export function useAutomationSettings() {
  return useQuery({ queryKey: automationKeys.settings, queryFn: () => api.get<{ data: AutomationSettings }>('/settings/automation').then((r) => r.data) })
}

/** The time zone send times are shown and chosen in: the saved one, or this browser's until settings are saved. */
export function useAccountTimeZone(): string {
  const settings = useAutomationSettings()
  return settings.data?.saved ? settings.data.timezone : browserTimeZone()
}

export function useSaveAutomationSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: AutomationSettingsInput) => api.put<{ data: AutomationSettings }>('/settings/automation', input).then((r) => r.data),
    onSuccess: (settings) => queryClient.setQueryData(automationKeys.settings, settings),
  })
}

export function useReviewQueue() {
  return useQuery({ queryKey: automationKeys.review, queryFn: () => api.get<{ data: ReviewItem[] }>('/automations/review').then((r) => r.data), refetchInterval: 30_000 })
}

export function useAutomationHistory(outcome: string, page: number) {
  return useQuery({
    queryKey: automationKeys.history(outcome, page),
    queryFn: ({ signal }) => api.get<Paginated<AutomationEvent>>(`/automations/history?page=${page}&per_page=25${outcome ? `&outcome=${outcome}` : ''}`, { signal }),
    placeholderData: keepPreviousData,
  })
}

/** Whether the scheduler and queue worker are running, checked every minute. */
export function useAutomationStatus() {
  return useQuery({ queryKey: automationKeys.status, queryFn: () => api.get<{ data: AutomationStatus }>('/automations/status').then((r) => r.data), refetchInterval: 60_000 })
}

function useReviewAction<I>(request: (input: I) => Promise<RecurringRun>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: automationKeys.all })
      void queryClient.invalidateQueries({ queryKey: recurringKeys.all })
      void queryClient.invalidateQueries({ queryKey: emailKeys.deliveries })
      void queryClient.invalidateQueries({ queryKey: ['invoices'] })
    },
  })
}

/** Approve an invoice made for review: email it now, or at `sendAt`. */
export function useApproveRun() {
  return useReviewAction(({ runId, sendAt }: { runId: number; sendAt: string | null }) =>
    api.post<{ data: RecurringRun }>(`/recurring-invoices/runs/${runId}/approve`, sendAt ? { send_at: sendAt } : {}).then((r) => r.data),
  )
}

export function useDismissRun() {
  return useReviewAction((runId: number) => api.post<{ data: RecurringRun }>(`/recurring-invoices/runs/${runId}/dismiss`).then((r) => r.data))
}

export function useNotifications() {
  return useQuery({
    queryKey: automationKeys.notifications,
    queryFn: () => api.get<{ data: AppNotification[]; unread: number }>('/notifications'),
    refetchInterval: 60_000,
  })
}

export function useMarkNotificationsRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string | null) => (id === null ? api.post<void>('/notifications/read-all') : api.post<void>(`/notifications/${id}/read`)),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: automationKeys.notifications }),
  })
}
