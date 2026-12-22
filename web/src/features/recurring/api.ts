import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Paginated } from '@/features/invoices/types'
import { api } from '@/lib/api'
import type { RecurringRule, RecurringRun, RuleInput, ScheduleInput } from './types'

export const recurringKeys = {
  all: ['recurring'] as const,
  list: (status: string, page: number) => ['recurring', 'list', status, page] as const,
  detail: (id: number) => ['recurring', 'detail', id] as const,
  runs: (id: number, page: number) => ['recurring', 'runs', id, page] as const,
  preview: (input: ScheduleInput) => ['recurring', 'preview', input] as const,
}

export function useRecurringRules(status: string, page: number) {
  return useQuery({
    queryKey: recurringKeys.list(status, page),
    queryFn: ({ signal }) => api.get<Paginated<RecurringRule>>(`/recurring-invoices?page=${page}&per_page=20${status ? `&status=${status}` : ''}`, { signal }),
    placeholderData: keepPreviousData,
  })
}

export function useRecurringRule(id: number | null) {
  return useQuery({
    queryKey: recurringKeys.detail(id ?? 0),
    queryFn: () => api.get<{ data: RecurringRule }>(`/recurring-invoices/${id}`).then((r) => r.data),
    enabled: id !== null,
    retry: false,
  })
}

/** Runs refresh every few seconds while any is still being made, or its email is still on its way. */
export function useRecurringRuns(id: number, page: number) {
  return useQuery({
    queryKey: recurringKeys.runs(id, page),
    queryFn: () => api.get<Paginated<RecurringRun>>(`/recurring-invoices/${id}/runs?page=${page}&per_page=10`),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.data.some((run) => run.status === 'pending' || run.status === 'running' || (run.email !== null && ['pending', 'queued', 'sending'].includes(run.email.status))) ? 3000 : false,
  })
}

/** The next run times of a schedule being edited, asked once typing pauses. */
export function useSchedulePreview(input: ScheduleInput | null) {
  return useQuery({
    queryKey: recurringKeys.preview(input as ScheduleInput),
    queryFn: ({ signal }) => api.post<{ data: string[] }>('/recurring-invoices/schedule-preview', input, { signal }).then((r) => r.data),
    enabled: input !== null,
    retry: false,
    staleTime: 60_000,
  })
}

function useRecurringMutation<I, O>(request: (input: I) => Promise<O>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: recurringKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['invoices'] })
    },
  })
}

export function useSaveRecurringRule() {
  return useRecurringMutation(({ id, input }: { id: number | null; input: RuleInput }) =>
    (id === null ? api.post<{ data: RecurringRule }>('/recurring-invoices', input) : api.put<{ data: RecurringRule }>(`/recurring-invoices/${id}`, input)).then((r) => r.data),
  )
}

export function useRuleAction() {
  return useRecurringMutation(({ id, action }: { id: number; action: 'pause' | 'resume' | 'cancel' | 'duplicate' }) => api.post<{ data: RecurringRule }>(`/recurring-invoices/${id}/${action}`).then((r) => r.data))
}

export function useRunNow() {
  return useRecurringMutation((id: number) => api.post<{ data: RecurringRun }>(`/recurring-invoices/${id}/run-now`).then((r) => r.data))
}

export function useRetryRun() {
  return useRecurringMutation((runId: number) => api.post<{ data: RecurringRun }>(`/recurring-invoices/runs/${runId}/retry`).then((r) => r.data))
}

export function useDeleteRecurringRule() {
  return useRecurringMutation((id: number) => api.delete<void>(`/recurring-invoices/${id}`))
}
