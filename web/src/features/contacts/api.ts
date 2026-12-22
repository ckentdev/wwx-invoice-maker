import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InvoiceSummary, Paginated } from '@/features/invoices/types'
import { api } from '@/lib/api'
import type { Contact, ContactInput, ImportResult } from './types'

export const contactKeys = {
  all: ['contacts'] as const,
  list: (params: ContactListParams) => ['contacts', 'list', params] as const,
  detail: (id: number) => ['contacts', 'detail', id] as const,
  invoices: (id: number, page: number) => ['contacts', 'invoices', id, page] as const,
  duplicates: (params: DuplicateParams) => ['contacts', 'duplicates', params] as const,
}

export interface ContactListParams {
  q: string
  sort: string
  page: number
  perPage: number
}

export function useContacts(params: ContactListParams, enabled = true) {
  return useQuery({
    queryKey: contactKeys.list(params),
    queryFn: ({ signal }) => {
      const search = new URLSearchParams({ sort: params.sort, page: String(params.page), per_page: String(params.perPage) })
      if (params.q) search.set('q', params.q)
      return api.get<Paginated<Contact>>(`/contacts?${search}`, { signal })
    },
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useContact(id: number | null) {
  return useQuery({
    queryKey: contactKeys.detail(id ?? 0),
    queryFn: () => api.get<{ data: Contact }>(`/contacts/${id}`).then((r) => r.data),
    enabled: id !== null,
    retry: false,
  })
}

export function useContactInvoices(id: number, page: number) {
  return useQuery({
    queryKey: contactKeys.invoices(id, page),
    queryFn: () => api.get<Paginated<InvoiceSummary>>(`/contacts/${id}/invoices?page=${page}&per_page=10`),
    placeholderData: keepPreviousData,
  })
}

interface DuplicateParams {
  name: string
  company: string
  emails: string[]
  ignore: number | null
}

/** Existing contacts that look like the one being entered (same email, name or company). */
export function useContactDuplicates(params: DuplicateParams) {
  const enabled = params.name.trim().length > 1 || params.company.trim().length > 1 || params.emails.some((email) => email.includes('@'))
  return useQuery({
    queryKey: contactKeys.duplicates(params),
    queryFn: ({ signal }) => {
      const search = new URLSearchParams()
      if (params.name.trim()) search.set('name', params.name.trim())
      if (params.company.trim()) search.set('company', params.company.trim())
      params.emails.filter((email) => email.includes('@')).forEach((email) => search.append('emails[]', email.trim()))
      if (params.ignore) search.set('ignore', String(params.ignore))
      return api.get<{ data: Contact[] }>(`/contacts/duplicates?${search}`, { signal }).then((r) => r.data)
    },
    enabled,
    staleTime: 30_000,
  })
}

function useContactMutation<I, O>(request: (input: I) => Promise<O>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: contactKeys.all }),
  })
}

export function useCreateContact() {
  return useContactMutation((input: ContactInput) => api.post<{ data: Contact }>('/contacts', input).then((r) => r.data))
}

export function useUpdateContact() {
  return useContactMutation(({ id, input }: { id: number; input: ContactInput }) => api.put<{ data: Contact }>(`/contacts/${id}`, input).then((r) => r.data))
}

export function useDeleteContact() {
  return useContactMutation((id: number) => api.delete<void>(`/contacts/${id}`))
}

export function useImportContacts() {
  return useContactMutation(({ file, mode }: { file: File; mode: 'preview' | 'import' }) => {
    const body = new FormData()
    body.append('file', file)
    body.append('mode', mode)
    return api.post<{ data: ImportResult }>('/contacts/import', body).then((r) => r.data)
  })
}
