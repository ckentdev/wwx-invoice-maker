import { lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { AppShell } from '@/components/layout/AppShell'
import { PageLoader } from '@/components/ui/feedback'
import { InvoicesPage } from '@/pages/invoices/InvoicesPage'
import { SignInPage } from '@/pages/SignInPage'

// Pages loaded on demand (AppShell shows a loader meanwhile). The editor carries the designer, drag-and-drop and
// PDF tooling, so keeping it out of the first load makes the invoice list appear sooner.
const InvoiceEditorPage = lazy(() => import('@/pages/invoices/InvoiceEditorPage').then((module) => ({ default: module.InvoiceEditorPage })))
const ContactsPage = lazy(() => import('@/pages/contacts/ContactsPage').then((module) => ({ default: module.ContactsPage })))
const ContactPage = lazy(() => import('@/pages/contacts/ContactPage').then((module) => ({ default: module.ContactPage })))
const TemplatesPage = lazy(() => import('@/pages/templates/TemplatesPage').then((module) => ({ default: module.TemplatesPage })))
const TemplateEditorPage = lazy(() => import('@/pages/templates/TemplateEditorPage').then((module) => ({ default: module.TemplateEditorPage })))
const EmailsPage = lazy(() => import('@/pages/emails/EmailsPage').then((module) => ({ default: module.EmailsPage })))
const EmailSettingsPage = lazy(() => import('@/pages/settings/EmailSettingsPage').then((module) => ({ default: module.EmailSettingsPage })))
const EmailTemplatesPage = lazy(() => import('@/pages/settings/EmailTemplatesPage').then((module) => ({ default: module.EmailTemplatesPage })))
const RecurringInvoicesPage = lazy(() => import('@/pages/recurring/RecurringInvoicesPage').then((module) => ({ default: module.RecurringInvoicesPage })))
const RecurringInvoicePage = lazy(() => import('@/pages/recurring/RecurringInvoicePage').then((module) => ({ default: module.RecurringInvoicePage })))
const AutomatedSendingPage = lazy(() => import('@/pages/automations/AutomatedSendingPage').then((module) => ({ default: module.AutomatedSendingPage })))
const AutomationHistoryPage = lazy(() => import('@/pages/automations/AutomationHistoryPage').then((module) => ({ default: module.AutomationHistoryPage })))
const AutomationSettingsPage = lazy(() => import('@/pages/settings/AutomationSettingsPage').then((module) => ({ default: module.AutomationSettingsPage })))
const NumberingSettingsPage = lazy(() => import('@/pages/settings/NumberingSettingsPage').then((module) => ({ default: module.NumberingSettingsPage })))
const GeneralSettingsPage = lazy(() => import('@/pages/settings/GeneralSettingsPage').then((module) => ({ default: module.GeneralSettingsPage })))
const AppearancePage = lazy(() => import('@/pages/settings/AppearancePage').then((module) => ({ default: module.AppearancePage })))

export function App() {
  const { user, loading } = useAuth()

  if (loading) return <PageLoader />
  if (!user) return <SignInPage />

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/invoices" replace />} />
          <Route path="invoices" element={<InvoicesPage />} />
          <Route path="invoices/drafts" element={<InvoicesPage key="drafts" status="draft" />} />
          <Route path="invoices/scheduled" element={<InvoicesPage key="scheduled" status="scheduled" />} />
          <Route path="invoices/sent" element={<InvoicesPage key="sent" status="sent" />} />
          <Route path="emails" element={<EmailsPage />} />
          <Route path="invoices/new" element={<InvoiceEditorPage />} />
          <Route path="invoices/:id" element={<InvoiceEditorPage />} />
          <Route path="contacts" element={<ContactsPage />} />
          <Route path="contacts/new" element={<ContactPage />} />
          <Route path="contacts/:id" element={<ContactPage />} />
          <Route path="templates" element={<TemplatesPage />} />
          <Route path="templates/:id/edit" element={<TemplateEditorPage />} />
          <Route path="automations" element={<Navigate to="/automations/recurring" replace />} />
          <Route path="automations/recurring" element={<RecurringInvoicesPage />} />
          <Route path="automations/recurring/:id" element={<RecurringInvoicePage />} />
          <Route path="automations/sending" element={<AutomatedSendingPage />} />
          <Route path="automations/history" element={<AutomationHistoryPage />} />
          <Route path="settings/numbering" element={<NumberingSettingsPage />} />
          <Route path="settings/email" element={<EmailSettingsPage />} />
          <Route path="settings/email/templates" element={<EmailTemplatesPage />} />
          <Route path="settings/automation" element={<AutomationSettingsPage />} />
          <Route path="settings/general" element={<GeneralSettingsPage />} />
          <Route path="settings/appearance" element={<AppearancePage />} />
          <Route path="settings" element={<Navigate to="/settings/general" replace />} />
          <Route path="*" element={<Navigate to="/invoices" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
