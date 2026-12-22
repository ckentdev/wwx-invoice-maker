<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreInvoiceTemplateRequest;
use App\Http\Requests\UpdateInvoiceTemplateRequest;
use App\Http\Resources\InvoiceTemplateResource;
use App\Models\InvoiceTemplate;
use App\Models\User;
use App\Support\Layout\TemplateLibrary;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class InvoiceTemplateController extends Controller
{
    /**
     * Built-in templates first (in their set order), then the user's own by name.
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        $templates = InvoiceTemplate::availableTo($request->user())
            ->orderByDesc('is_system')
            ->orderBy('sort_order')
            ->orderBy('name')
            ->orderBy('id')
            ->get();

        return InvoiceTemplateResource::collection($templates);
    }

    /**
     * Save a design as a new custom template.
     */
    public function store(StoreInvoiceTemplateRequest $request): JsonResponse
    {
        $template = $request->user()->invoiceTemplates()->create($request->validated());

        return InvoiceTemplateResource::make($template)->response()->setStatusCode(201);
    }

    public function show(InvoiceTemplate $template): InvoiceTemplateResource
    {
        Gate::authorize('view', $template);

        return InvoiceTemplateResource::make($template);
    }

    /**
     * Rename or redesign a custom template.
     */
    public function update(UpdateInvoiceTemplateRequest $request, InvoiceTemplate $template): InvoiceTemplateResource
    {
        $template->update($request->validated());

        return InvoiceTemplateResource::make($template);
    }

    /**
     * Delete a custom template. Invoices made from it keep their design.
     */
    public function destroy(InvoiceTemplate $template): Response
    {
        Gate::authorize('delete', $template);

        $template->delete();

        return response()->noContent();
    }

    /**
     * Copy any template the user can see into a new custom template they can edit.
     */
    public function duplicate(Request $request, InvoiceTemplate $template): JsonResponse
    {
        Gate::authorize('view', $template);
        $validated = $request->validate(['name' => ['nullable', 'string', 'max:80']]);
        $user = $request->user();

        $copy = $user->invoiceTemplates()->make([
            'name' => $this->freeName($user, $validated['name'] ?? "{$template->name} (copy)"),
            'description' => $template->description,
            'layout_config' => $template->layout_config,
        ]);
        $copy->based_on = $template->is_system ? $template->system_key : $template->based_on;
        $copy->save();

        return InvoiceTemplateResource::make($copy)->response()->setStatusCode(201);
    }

    /**
     * Put a custom template copied from a built-in back to that built-in's current design.
     */
    public function restore(InvoiceTemplate $template, TemplateLibrary $library): InvoiceTemplateResource
    {
        Gate::authorize('update', $template);

        $layout = $template->based_on ? $library->layout($template->based_on) : null;
        if ($layout === null) {
            throw ValidationException::withMessages(['template' => 'This template was not made from a built-in template, so there is nothing to restore.']);
        }

        $template->update(['layout_config' => $layout]);

        return InvoiceTemplateResource::make($template);
    }

    /**
     * "Name", or "Name 2", "Name 3"… when the user already has a template called that.
     */
    private function freeName(User $user, string $name): string
    {
        $name = mb_substr($name, 0, 76);
        $taken = $user->invoiceTemplates()->pluck('name')->all();
        $candidate = $name;
        for ($n = 2; in_array($candidate, $taken, true); $n++) {
            $candidate = "{$name} {$n}";
        }

        return $candidate;
    }
}
