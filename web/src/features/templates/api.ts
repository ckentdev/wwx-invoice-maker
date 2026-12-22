import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Layout } from '@/features/designer/spec'
import type { Invoice, InvoiceTemplate } from '@/features/invoices/types'
import { api } from '@/lib/api'

const KEY = ['templates']

export function useTemplates() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ data: InvoiceTemplate[] }>('/templates').then((r) => r.data),
    staleTime: 60_000,
  })
}

function useTemplateMutation<T>(request: (input: T) => Promise<InvoiceTemplate | void>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export function useCreateTemplate() {
  return useTemplateMutation((input: { name: string; description: string | null; layout_config: Layout }) =>
    api.post<{ data: InvoiceTemplate }>('/templates', input).then((r) => r.data),
  )
}

export function useUpdateTemplate() {
  return useTemplateMutation(({ id, ...changes }: { id: number; name?: string; description?: string | null; layout_config?: Layout }) =>
    api.patch<{ data: InvoiceTemplate }>(`/templates/${id}`, changes).then((r) => r.data),
  )
}

export function useDeleteTemplate() {
  return useTemplateMutation((id: number) => api.delete<void>(`/templates/${id}`))
}

export function useDuplicateTemplate() {
  return useTemplateMutation((id: number) => api.post<{ data: InvoiceTemplate }>(`/templates/${id}/duplicate`, {}).then((r) => r.data))
}

export function useRestoreTemplate() {
  return useTemplateMutation((id: number) => api.post<{ data: InvoiceTemplate }>(`/templates/${id}/restore`).then((r) => r.data))
}

/** Copy an invoice into a new draft. Leave the number empty for the next automatic one. */
export function useDuplicateInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, invoiceNumber, today }: { id: number; invoiceNumber: string | null; today: string }) =>
      api.post<{ data: Invoice }>(`/invoices/${id}/duplicate`, { invoice_number: invoiceNumber, today }).then((r) => r.data),
    onSuccess: (invoice) => {
      queryClient.setQueryData(['invoices', 'detail', invoice.id], invoice)
      void queryClient.invalidateQueries({ queryKey: ['invoices', 'list'] })
      void queryClient.invalidateQueries({ queryKey: ['number-settings'] })
    },
  })
}
