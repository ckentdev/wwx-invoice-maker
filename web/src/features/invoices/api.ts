import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { AccountSettings, Invoice, InvoiceContent, InvoiceDefaults, InvoiceStatus, InvoiceSummary, NumberFormat, NumberSettings, Paginated, UploadedAsset } from './types'

export const invoiceKeys = {
  all: ['invoices'] as const,
  list: (params: InvoiceListParams) => ['invoices', 'list', params] as const,
  detail: (id: number) => ['invoices', 'detail', id] as const,
  defaults: (date: string) => ['invoices', 'defaults', date] as const,
}

export interface InvoiceListParams {
  q: string
  sort: string
  page: number
  perPage: number
  status?: InvoiceStatus
}

export function useInvoices(params: InvoiceListParams) {
  return useQuery({
    queryKey: invoiceKeys.list(params),
    queryFn: ({ signal }) => {
      const search = new URLSearchParams({ sort: params.sort, page: String(params.page), per_page: String(params.perPage) })
      if (params.q) search.set('q', params.q)
      if (params.status) search.set('status', params.status)
      return api.get<Paginated<InvoiceSummary>>(`/invoices?${search}`, { signal })
    },
    placeholderData: keepPreviousData,
  })
}

export function useInvoice(id: number | null) {
  return useQuery({
    queryKey: invoiceKeys.detail(id ?? 0),
    queryFn: () => api.get<{ data: Invoice }>(`/invoices/${id}`).then((r) => r.data),
    enabled: id !== null,
  })
}

/** A blank invoice built from the user's settings; nothing is saved and the number is only a preview. */
export function useInvoiceDefaults(date: string, enabled: boolean, templateId: number | null = null) {
  return useQuery({
    queryKey: [...invoiceKeys.defaults(date), templateId],
    queryFn: () => api.get<{ data: InvoiceDefaults }>(`/invoices/defaults?invoice_date=${date}${templateId ? `&template_id=${templateId}` : ''}`).then((r) => r.data),
    enabled,
    staleTime: 0,
  })
}

export type InvoicePayload = Omit<InvoiceContent, 'sender_details'> & {
  invoice_number: string | null
  sender_details: Omit<InvoiceContent['sender_details'], 'logo_url'>
  lock_version?: number
}

export function useSaveInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number | null; payload: InvoicePayload }) =>
      (id === null ? api.post<{ data: Invoice }>('/invoices', payload) : api.put<{ data: Invoice }>(`/invoices/${id}`, payload)).then((r) => r.data),
    onSuccess: (invoice) => {
      queryClient.setQueryData(invoiceKeys.detail(invoice.id), invoice)
      void queryClient.invalidateQueries({ queryKey: ['invoices', 'list'] })
    },
  })
}

export function useDeleteInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete(`/invoices/${id}`),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: invoiceKeys.detail(id) })
      void queryClient.invalidateQueries({ queryKey: ['invoices', 'list'] })
    },
  })
}

export function useAccountSettings() {
  return useQuery({
    queryKey: ['account-settings'],
    queryFn: () => api.get<{ data: AccountSettings }>('/settings').then((r) => r.data),
  })
}

export function useSaveAccountSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (settings: Omit<AccountSettings, 'sender_details'> & { sender_details: Omit<AccountSettings['sender_details'], 'logo_url'> }) =>
      api.put<{ data: AccountSettings }>('/settings', settings).then((r) => r.data),
    onSuccess: (settings) => {
      queryClient.setQueryData(['account-settings'], settings)
      void queryClient.invalidateQueries({ queryKey: ['invoices', 'defaults'] })
    },
  })
}

export function useNumberSettings() {
  return useQuery({
    queryKey: ['number-settings'],
    queryFn: () => api.get<{ data: NumberSettings }>('/invoice-number-settings').then((r) => r.data),
  })
}

export function useSaveNumberSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (settings: NumberFormat & { next_number?: number }) => api.put<{ data: NumberSettings }>('/invoice-number-settings', settings).then((r) => r.data),
    onSuccess: (settings) => {
      queryClient.setQueryData(['number-settings'], settings)
      void queryClient.invalidateQueries({ queryKey: ['invoices', 'defaults'] })
    },
  })
}

/** The number the next invoice would get with these (possibly unsaved) format settings. */
export function useNumberPreview(format: (Partial<NumberFormat> & { invoice_date?: string }) | null) {
  return useQuery<string>({
    queryKey: ['number-preview', format],
    queryFn: ({ signal }) => api.post<{ data: { invoice_number: string } }>('/invoice-numbers/preview', format, { signal }).then((r) => r.data.invoice_number),
    enabled: format !== null,
    placeholderData: keepPreviousData,
    retry: false,
  })
}

export function uploadLogo(file: File): Promise<UploadedAsset> {
  const body = new FormData()
  body.append('logo', file)
  return api.post<{ data: UploadedAsset }>('/uploads/logo', body).then((r) => r.data)
}
