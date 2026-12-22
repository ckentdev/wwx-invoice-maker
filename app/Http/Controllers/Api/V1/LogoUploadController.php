<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\UploadLogoRequest;
use App\Http\Resources\AssetResource;
use App\Services\LogoUploader;
use Illuminate\Http\JsonResponse;

class LogoUploadController extends Controller
{
    /**
     * Store a logo for the signed-in user. Reference it from sender_details.logo_asset_id.
     */
    public function store(UploadLogoRequest $request, LogoUploader $uploader): JsonResponse
    {
        $asset = $uploader->store($request->user(), $request->file('logo'));

        return AssetResource::make($asset)->response()->setStatusCode(201);
    }
}
