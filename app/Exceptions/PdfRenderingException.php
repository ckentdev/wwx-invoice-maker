<?php

namespace App\Exceptions;

use Exception;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The PDF could not be produced (no browser found, a timeout, or the renderer failed). The details are logged;
 * the client gets a plain message without internals.
 */
class PdfRenderingException extends Exception
{
    public function render(Request $request): JsonResponse
    {
        return response()->json(['message' => 'The PDF could not be created right now. Please try again in a moment.'], 503);
    }
}
