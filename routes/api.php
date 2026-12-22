<?php

use App\Http\Controllers\Api\V1\AccountSettingController;
use App\Http\Controllers\Api\V1\AppearanceController;
use App\Http\Controllers\Api\V1\AssetFileController;
use App\Http\Controllers\Api\V1\Auth\GoogleAuthController;
use App\Http\Controllers\Api\V1\Auth\RegistrationController;
use App\Http\Controllers\Api\V1\Auth\SessionController;
use App\Http\Controllers\Api\V1\AutomationController;
use App\Http\Controllers\Api\V1\AutomationSettingController;
use App\Http\Controllers\Api\V1\ContactController;
use App\Http\Controllers\Api\V1\EmailSettingController;
use App\Http\Controllers\Api\V1\InvoiceController;
use App\Http\Controllers\Api\V1\InvoiceDefaultsController;
use App\Http\Controllers\Api\V1\InvoiceDuplicateController;
use App\Http\Controllers\Api\V1\InvoiceEmailController;
use App\Http\Controllers\Api\V1\InvoiceEmailDeliveryController;
use App\Http\Controllers\Api\V1\InvoiceEmailTemplateController;
use App\Http\Controllers\Api\V1\InvoiceNumberPreviewController;
use App\Http\Controllers\Api\V1\InvoiceNumberSettingController;
use App\Http\Controllers\Api\V1\InvoicePdfController;
use App\Http\Controllers\Api\V1\InvoiceTemplateController;
use App\Http\Controllers\Api\V1\LogoUploadController;
use App\Http\Controllers\Api\V1\MeController;
use App\Http\Controllers\Api\V1\NotificationController;
use App\Http\Controllers\Api\V1\RecurringInvoiceController;
use App\Http\Controllers\Api\V1\SearchController;
use App\Http\Controllers\Api\V1\StickyNoteController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->name('v1.')->group(function () {
    Route::post('/auth/register', [RegistrationController::class, 'store'])->middleware('throttle:register')->name('auth.register');
    Route::post('/auth/login', [SessionController::class, 'store'])->middleware('throttle:login')->name('auth.login');
    Route::get('/auth/google', [GoogleAuthController::class, 'show'])->name('auth.google.show');
    Route::get('/auth/google/redirect', [GoogleAuthController::class, 'redirect'])->middleware('throttle:google-auth')->name('auth.google.redirect');
    Route::get('/auth/google/callback', [GoogleAuthController::class, 'callback'])->middleware('throttle:google-auth')->name('auth.google.callback');
    Route::post('/auth/google/exchange', [GoogleAuthController::class, 'exchange'])->middleware('throttle:google-auth')->name('auth.google.exchange');

    // Loaded by <img> tags, which cannot send the token: access comes from the expiring signature instead.
    Route::get('/assets/{asset}/file', [AssetFileController::class, 'show'])->middleware('signed:relative')->name('assets.file');
    Route::get('/invoices/{invoice}/pdf/file', [InvoicePdfController::class, 'file'])->middleware(['signed:relative', 'throttle:pdf'])->name('invoices.pdf.file');

    Route::middleware('auth:sanctum')->group(function () {
        Route::post('/auth/logout', [SessionController::class, 'destroy'])->name('auth.logout');

        Route::get('/me', [MeController::class, 'show'])->name('me.show');
        Route::patch('/me/appearance', [AppearanceController::class, 'update'])->name('me.appearance.update');

        Route::get('/settings', [AccountSettingController::class, 'show'])->name('settings.show');
        Route::put('/settings', [AccountSettingController::class, 'update'])->name('settings.update');

        Route::get('/invoice-number-settings', [InvoiceNumberSettingController::class, 'show'])->name('invoice-number-settings.show');
        Route::put('/invoice-number-settings', [InvoiceNumberSettingController::class, 'update'])->name('invoice-number-settings.update');
        Route::post('/invoice-numbers/preview', InvoiceNumberPreviewController::class)->name('invoice-numbers.preview');

        Route::get('/invoices/defaults', InvoiceDefaultsController::class)->name('invoices.defaults');
        Route::apiResource('invoices', InvoiceController::class);
        Route::get('/invoices/{invoice}/pdf', [InvoicePdfController::class, 'show'])->middleware('throttle:pdf')->name('invoices.pdf.show');
        Route::post('/invoices/{invoice}/pdf', [InvoicePdfController::class, 'store'])->middleware('throttle:pdf')->name('invoices.pdf.store');
        Route::post('/invoices/{invoice}/duplicate', [InvoiceDuplicateController::class, 'store'])->name('invoices.duplicate');

        Route::get('/invoices/{invoice}/email/compose', [InvoiceEmailController::class, 'compose'])->name('invoices.email.compose');
        Route::post('/invoices/{invoice}/send', [InvoiceEmailController::class, 'send'])->middleware('throttle:email-send')->name('invoices.send');
        Route::post('/invoices/{invoice}/schedule-email', [InvoiceEmailController::class, 'schedule'])->middleware('throttle:email-send')->name('invoices.schedule-email');
        Route::get('/invoices/{invoice}/email-history', [InvoiceEmailController::class, 'history'])->name('invoices.email-history');
        Route::get('/invoices/{invoice}/activity', [InvoiceEmailController::class, 'activity'])->name('invoices.activity');

        Route::get('/invoice-email-deliveries', [InvoiceEmailDeliveryController::class, 'index'])->name('invoice-email-deliveries.index');
        Route::get('/invoice-email-deliveries/{delivery}', [InvoiceEmailDeliveryController::class, 'show'])->name('invoice-email-deliveries.show');
        Route::post('/invoice-email-deliveries/{delivery}/retry', [InvoiceEmailDeliveryController::class, 'retry'])->middleware('throttle:email-send')->name('invoice-email-deliveries.retry');
        Route::put('/invoice-email-deliveries/{delivery}', [InvoiceEmailDeliveryController::class, 'update'])->name('invoice-email-deliveries.update');
        Route::post('/invoice-email-deliveries/{delivery}/send-now', [InvoiceEmailDeliveryController::class, 'sendNow'])->middleware('throttle:email-send')->name('invoice-email-deliveries.send-now');
        Route::post('/invoice-email-deliveries/{delivery}/cancel', [InvoiceEmailDeliveryController::class, 'cancel'])->name('invoice-email-deliveries.cancel');

        Route::post('/invoice-email-templates/preview', [InvoiceEmailTemplateController::class, 'preview'])->name('invoice-email-templates.preview');
        Route::get('/invoice-email-templates', [InvoiceEmailTemplateController::class, 'index'])->name('invoice-email-templates.index');
        Route::post('/invoice-email-templates', [InvoiceEmailTemplateController::class, 'store'])->name('invoice-email-templates.store');
        Route::put('/invoice-email-templates/{template}', [InvoiceEmailTemplateController::class, 'update'])->name('invoice-email-templates.update');
        Route::delete('/invoice-email-templates/{template}', [InvoiceEmailTemplateController::class, 'destroy'])->name('invoice-email-templates.destroy');
        Route::post('/invoice-email-templates/{template}/restore', [InvoiceEmailTemplateController::class, 'restore'])->name('invoice-email-templates.restore');

        Route::post('/recurring-invoices/schedule-preview', [RecurringInvoiceController::class, 'previewSchedule'])->name('recurring-invoices.schedule-preview');
        Route::post('/recurring-invoices/runs/{run}/approve', [RecurringInvoiceController::class, 'approveRun'])->middleware('throttle:email-send')->name('recurring-invoices.runs.approve');
        Route::post('/recurring-invoices/runs/{run}/dismiss', [RecurringInvoiceController::class, 'dismissRun'])->name('recurring-invoices.runs.dismiss');
        Route::post('/recurring-invoices/runs/{run}/retry', [RecurringInvoiceController::class, 'retryRun'])->name('recurring-invoices.runs.retry');
        Route::apiResource('recurring-invoices', RecurringInvoiceController::class);
        Route::post('/recurring-invoices/{recurring_invoice}/pause', [RecurringInvoiceController::class, 'pause'])->name('recurring-invoices.pause');
        Route::post('/recurring-invoices/{recurring_invoice}/resume', [RecurringInvoiceController::class, 'resume'])->name('recurring-invoices.resume');
        Route::post('/recurring-invoices/{recurring_invoice}/cancel', [RecurringInvoiceController::class, 'cancel'])->name('recurring-invoices.cancel');
        Route::post('/recurring-invoices/{recurring_invoice}/run-now', [RecurringInvoiceController::class, 'runNow'])->name('recurring-invoices.run-now');
        Route::post('/recurring-invoices/{recurring_invoice}/duplicate', [RecurringInvoiceController::class, 'duplicate'])->name('recurring-invoices.duplicate');
        Route::get('/recurring-invoices/{recurring_invoice}/runs', [RecurringInvoiceController::class, 'runs'])->name('recurring-invoices.runs');

        Route::get('/settings/automation', [AutomationSettingController::class, 'show'])->name('settings.automation.show');
        Route::put('/settings/automation', [AutomationSettingController::class, 'update'])->name('settings.automation.update');
        Route::get('/automations/review', [AutomationController::class, 'review'])->name('automations.review');
        Route::get('/automations/history', [AutomationController::class, 'events'])->name('automations.history');
        Route::get('/automations/status', [AutomationController::class, 'status'])->name('automations.status');

        Route::get('/notifications', [NotificationController::class, 'index'])->name('notifications.index');
        Route::post('/notifications/read-all', [NotificationController::class, 'readAll'])->name('notifications.read-all');
        Route::post('/notifications/{notification}/read', [NotificationController::class, 'read'])->name('notifications.read');

        Route::get('/settings/email', [EmailSettingController::class, 'show'])->name('settings.email.show');
        Route::put('/settings/email', [EmailSettingController::class, 'update'])->name('settings.email.update');
        Route::post('/settings/email/test', [EmailSettingController::class, 'test'])->middleware('throttle:email-test')->name('settings.email.test');

        Route::apiResource('templates', InvoiceTemplateController::class)->parameters(['templates' => 'template']);
        Route::post('/templates/{template}/duplicate', [InvoiceTemplateController::class, 'duplicate'])->name('templates.duplicate');
        Route::post('/templates/{template}/restore', [InvoiceTemplateController::class, 'restore'])->name('templates.restore');

        // Fixed paths before the {contact} routes, so "duplicates" is not read as an id.
        Route::get('/contacts/duplicates', [ContactController::class, 'duplicates'])->name('contacts.duplicates');
        Route::post('/contacts/import', [ContactController::class, 'import'])->middleware('throttle:uploads')->name('contacts.import');
        Route::apiResource('contacts', ContactController::class);
        Route::get('/contacts/{contact}/invoices', [ContactController::class, 'invoices'])->name('contacts.invoices');
        Route::post('/contacts/{contact}/emails', [ContactController::class, 'addEmail'])->name('contacts.emails.store');

        Route::post('/uploads/logo', [LogoUploadController::class, 'store'])->middleware('throttle:uploads')->name('uploads.logo');

        Route::get('/search', SearchController::class)->name('search');

        Route::apiResource('sticky-notes', StickyNoteController::class)->except('show');
    });
});
