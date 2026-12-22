<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\EmailProvider;
use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateEmailSettingsRequest;
use App\Http\Resources\EmailSettingResource;
use App\Models\EmailSetting;
use App\Models\User;
use App\Services\Email\EmailFailure;
use App\Services\Email\InvoiceMailerFactory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Mail\Message;
use Illuminate\Support\Arr;
use Throwable;

class EmailSettingController extends Controller
{
    public function show(Request $request): EmailSettingResource
    {
        return EmailSettingResource::make($this->settings($request->user()));
    }

    /**
     * Save the settings. A new SMTP password replaces the saved one; leaving it out keeps it. Changing the
     * server clears the last test result, which no longer applies.
     */
    public function update(UpdateEmailSettingsRequest $request): JsonResponse
    {
        $settings = $this->settings($request->user());
        $data = Arr::except($request->validated(), ['smtp_password', 'clear_password']);
        if ($data['provider'] === EmailProvider::System->value) {
            // Keep any SMTP details for switching back, but they are not used.
            $data = Arr::only($data, ['provider', 'from_name', 'from_email', 'reply_to']);
        }
        $settings->fill($data);

        if ($request->boolean('clear_password')) {
            $settings->smtp_password = null;
        } elseif (filled($request->validated('smtp_password'))) {
            $settings->smtp_password = $request->validated('smtp_password');
        }

        if ($settings->isDirty(['provider', 'smtp_host', 'smtp_port', 'smtp_encryption', 'smtp_username', 'smtp_password', 'from_email'])) {
            $settings->forceFill(['last_tested_at' => null, 'last_test_succeeded' => null, 'last_test_error' => null]);
        }
        $settings->save();

        // Settings are one record per account: saving them is always an update, even the first time.
        return EmailSettingResource::make($settings)->response()->setStatusCode(200);
    }

    /**
     * Send a short test email with the saved settings, right away, and report what happened.
     */
    public function test(Request $request, InvoiceMailerFactory $mailers): JsonResponse
    {
        $validated = $request->validate(['to' => ['nullable', 'string', 'email', 'max:255']]);
        $user = $request->user();
        $to = $validated['to'] ?? $user->email;
        $settings = $this->settings($user);

        try {
            $outgoing = $mailers->for($user->setRelation('emailSetting', $settings));
            $outgoing->mailer->raw(
                "This is a test email from Invoice Maker.\n\nIf you can read this, your invoice emails can be sent with these settings.",
                function (Message $message) use ($outgoing, $to): void {
                    $message->to($to)->from($outgoing->fromEmail, $outgoing->fromName)->subject('Invoice Maker test email');
                    if ($outgoing->replyTo) {
                        $message->replyTo($outgoing->replyTo);
                    }
                },
            );
            $ok = true;
            $message = "A test email was sent to {$to}. Check that inbox (and its spam folder).";
        } catch (Throwable $error) {
            $ok = false;
            $message = EmailFailure::from($error)->message;
        }

        if ($settings->exists) {
            $settings->forceFill(['last_tested_at' => now(), 'last_test_succeeded' => $ok, 'last_test_error' => $ok ? null : mb_substr($message, 0, 500)])->save();
        }

        return response()->json(['data' => ['ok' => $ok, 'message' => $message, 'settings' => EmailSettingResource::make($settings)->resolve($request)]], $ok ? 200 : 422);
    }

    private function settings(User $user): EmailSetting
    {
        // Read from the database rather than a cached relation, so a first save is never inserted twice.
        return $user->emailSetting()->first() ?? $user->emailSetting()->make();
    }
}
