<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreStickyNoteRequest;
use App\Http\Requests\UpdateStickyNoteRequest;
use App\Http\Resources\StickyNoteResource;
use App\Models\StickyNote;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

class StickyNoteController extends Controller
{
    /**
     * The signed-in user's notes, newest first.
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        $notes = $request->user()->stickyNotes()
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(200)
            ->get();

        return StickyNoteResource::collection($notes);
    }

    /**
     * Create a note for the signed-in user.
     */
    public function store(StoreStickyNoteRequest $request): StickyNoteResource
    {
        $note = $request->user()->stickyNotes()->create($request->validated())->refresh();

        return StickyNoteResource::make($note);
    }

    /**
     * Update one of the signed-in user's notes.
     */
    public function update(UpdateStickyNoteRequest $request, StickyNote $stickyNote): StickyNoteResource
    {
        $stickyNote->update($request->validated());

        return StickyNoteResource::make($stickyNote);
    }

    /**
     * Delete one of the signed-in user's notes.
     */
    public function destroy(StickyNote $stickyNote): Response
    {
        Gate::authorize('delete', $stickyNote);

        $stickyNote->delete();

        return response()->noContent();
    }
}
