<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Tells the user something an automation needs them for: an invoice ready for review, or something that failed and
 * has a way to recover. Always shown in the app; also emailed to the account when the user asked for that.
 */
class AutomationAlert extends Notification implements ShouldQueue
{
    use Queueable;

    /**
     * @param  'review'|'failure'  $kind
     * @param  string  $url  The app path that resolves it, such as /automations/sending.
     */
    public function __construct(
        public readonly string $kind,
        public readonly string $title,
        public readonly string $message,
        public readonly string $url,
        public readonly bool $byEmail = false,
    ) {
        $this->afterCommit();
    }

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return $this->byEmail ? ['database', 'mail'] : ['database'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $base = rtrim(explode(',', (string) config('invoices.frontend_url'))[0], '/');

        return (new MailMessage)
            ->subject($this->title)
            ->line($this->message)
            ->action($this->kind === 'review' ? 'Review it' : 'Open Invoice Maker', $base.$this->url);
    }

    /**
     * @return array<string, string>
     */
    public function toArray(object $notifiable): array
    {
        return ['kind' => $this->kind, 'title' => $this->title, 'message' => $this->message, 'url' => $this->url];
    }
}
