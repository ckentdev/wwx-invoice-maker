import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Paginated } from '@/features/invoices/types'
import { api, ApiError } from '@/lib/api'
import type { ActivityEntry, ComposeDefaults, EmailDelivery, EmailSettings, EmailSettingsInput, EmailTemplate, Placeholder, ScheduleEmailInput, SendEmailInput, UpdateScheduledEmailInput } from './types'

export const emailKeys = {
  settings: ['email', 'settings'] as const,
  templates: ['email', 'templates'] as const,
  deliveries: ['email', 'deliveries'] as const,
  deliveryList: (params: DeliveryListParams) => ['email', 'deliveries', 'list', params] as const,
  delivery: (id: number) => ['email', 'deliveries', 'detail', id] as const,
  compose: (invoiceId: number) => ['email', 'compose', invoiceId] as const,
  history: (invoiceId: number) => ['email', 'history', invoiceId] as const,
  activity: (invoiceId: number) => ['invoices', 'activity', invoiceId] as const,
}

export function useEmailSettings() {
  return useQuery({ queryKey: emailKeys.settings, queryFn: () => api.get<{ data: EmailSettings }>('/settings/email').then((r) => r.data) })
}

export function useSaveEmailSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: EmailSettingsInput) => api.put<{ data: EmailSettings }>('/settings/email', input).then((r) => r.data),
    onSuccess: (settings) => queryClient.setQueryData(emailKeys.settings, settings),
  })
}

export interface TestResult {
  ok: boolean
  message: string
  settings: EmailSettings
}

/** Sends a test email; resolves with the result whether or not the server accepted it. */
export function useSendTestEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (to: string | null): Promise<TestResult> => {
      try {
        return (await api.post<{ data: TestResult }>('/settings/email/test', { to })).data
      } catch (error) {
        // A failed test still answers with the result to show.
        const result = error instanceof ApiError ? (error.data as { data?: TestResult } | null)?.data : undefined
        if (result) return result
        throw error
      }
    },
    onSuccess: (result) => queryClient.setQueryData(emailKeys.settings, result.settings),
  })
}

export function useEmailTemplates() {
  return useQuery({
    queryKey: emailKeys.templates,
    queryFn: () => api.get<{ data: EmailTemplate[]; meta: { placeholders: Placeholder[]; standard: { subject: string; body: string } } }>('/invoice-email-templates'),
  })
}

function useTemplateMutation<I, O>(request: (input: I) => Promise<O>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: request, onSuccess: () => void queryClient.invalidateQueries({ queryKey: emailKeys.templates }) })
}

type TemplateInput = { name: string; subject: string; body: string; is_default: boolean }

export function useSaveEmailTemplate() {
  return useTemplateMutation(({ id, input }: { id: number | null; input: TemplateInput }) =>
    (id === null ? api.post<{ data: EmailTemplate }>('/invoice-email-templates', input) : api.put<{ data: EmailTemplate }>(`/invoice-email-templates/${id}`, input)).then((r) => r.data),
  )
}

export function useDeleteEmailTemplate() {
  return useTemplateMutation((id: number) => api.delete<void>(`/invoice-email-templates/${id}`))
}

export function useRestoreEmailTemplate() {
  return useTemplateMutation((id: number) => api.post<{ data: EmailTemplate }>(`/invoice-email-templates/${id}/restore`).then((r) => r.data))
}

export function useComposeDefaults(invoiceId: number | null) {
  return useQuery({
    queryKey: emailKeys.compose(invoiceId ?? 0),
    queryFn: () => api.get<{ data: ComposeDefaults }>(`/invoices/${invoiceId}/email/compose`).then((r) => r.data),
    enabled: invoiceId !== null,
    staleTime: 0,
  })
}

/** Everything that shows an email or its invoice's status, refreshed after an email changes. */
function refreshAfter(queryClient: ReturnType<typeof useQueryClient>, delivery: EmailDelivery) {
  queryClient.setQueryData(emailKeys.delivery(delivery.id), delivery)
  void queryClient.invalidateQueries({ queryKey: emailKeys.deliveries })
  void queryClient.invalidateQueries({ queryKey: emailKeys.history(delivery.invoice_id) })
  void queryClient.invalidateQueries({ queryKey: emailKeys.activity(delivery.invoice_id) })
  // Scheduling and canceling change the invoice's status (Scheduled).
  void queryClient.invalidateQueries({ queryKey: ['invoices'] })
  void queryClient.invalidateQueries({ queryKey: ['automations'] })
}

export function useSendInvoiceEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ invoiceId, input }: { invoiceId: number; input: SendEmailInput }) => api.post<{ data: EmailDelivery }>(`/invoices/${invoiceId}/send`, input).then((r) => r.data),
    onSuccess: (delivery) => refreshAfter(queryClient, delivery),
  })
}

export function useScheduleInvoiceEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ invoiceId, input }: { invoiceId: number; input: ScheduleEmailInput }) => api.post<{ data: EmailDelivery }>(`/invoices/${invoiceId}/schedule-email`, input).then((r) => r.data),
    onSuccess: (delivery) => refreshAfter(queryClient, delivery),
  })
}

export function useUpdateScheduledEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: UpdateScheduledEmailInput }) => api.put<{ data: EmailDelivery }>(`/invoice-email-deliveries/${id}`, input).then((r) => r.data),
    onSuccess: (delivery) => refreshAfter(queryClient, delivery),
  })
}

/** One email, refreshed every two seconds while it is still on its way. */
export function useDelivery(id: number | null) {
  return useQuery({
    queryKey: emailKeys.delivery(id ?? 0),
    queryFn: () => api.get<{ data: EmailDelivery }>(`/invoice-email-deliveries/${id}`).then((r) => r.data),
    enabled: id !== null,
    refetchInterval: (query) => (query.state.data && ['queued', 'sending', 'pending'].includes(query.state.data.status) ? 2000 : false),
  })
}

export interface DeliveryListParams {
  status: string
  from: string
  to: string
  recipient: string
  invoice: string
  page: number
  /** 'automated' for scheduled and automation emails only. */
  source?: string
}

export function useDeliveries(params: DeliveryListParams) {
  return useQuery({
    queryKey: emailKeys.deliveryList(params),
    queryFn: ({ signal }) => {
      const search = new URLSearchParams({ page: String(params.page), per_page: '20' })
      for (const key of ['status', 'from', 'to', 'recipient', 'invoice', 'source'] as const) if (params[key]) search.set(key, params[key] as string)
      return api.get<Paginated<EmailDelivery>>(`/invoice-email-deliveries?${search}`, { signal })
    },
    placeholderData: keepPreviousData,
    // Keep the list current while anything in it is still on its way.
    refetchInterval: (query) => (query.state.data?.data.some((delivery) => ['queued', 'sending'].includes(delivery.status)) ? 4000 : false),
  })
}

export function useInvoiceEmails(invoiceId: number) {
  return useQuery({ queryKey: emailKeys.history(invoiceId), queryFn: () => api.get<{ data: EmailDelivery[] }>(`/invoices/${invoiceId}/email-history`).then((r) => r.data) })
}

export function useInvoiceActivity(invoiceId: number, enabled = true) {
  return useQuery({ queryKey: emailKeys.activity(invoiceId), queryFn: () => api.get<{ data: ActivityEntry[] }>(`/invoices/${invoiceId}/activity`).then((r) => r.data), enabled })
}

function useDeliveryAction(path: 'retry' | 'cancel' | 'send-now') {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.post<{ data: EmailDelivery }>(`/invoice-email-deliveries/${id}/${path}`).then((r) => r.data),
    onSuccess: (delivery) => refreshAfter(queryClient, delivery),
  })
}

export const useRetryDelivery = () => useDeliveryAction('retry')
export const useCancelDelivery = () => useDeliveryAction('cancel')
export const useSendDeliveryNow = () => useDeliveryAction('send-now')
