<?php

use Illuminate\Foundation\Application;
use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

// Hosted at /invoice, with this file in public/. A rewrite can execute this
// front controller while the URL is still /invoice/api/..., and Laravel then
// fails to match every API route. Align the URL with this script's directory.
$scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
$requestUri = $_SERVER['REQUEST_URI'] ?? '/';
$requestPath = parse_url($requestUri, PHP_URL_PATH) ?: '/';

if ($scriptDir !== '/' && $scriptDir !== '.' && $requestPath !== $scriptDir && ! str_starts_with($requestPath, $scriptDir.'/')) {
    $appDir = preg_replace('#/public$#', '', $scriptDir) ?? $scriptDir;
    $insideApp = $appDir !== '' && ($requestPath === $appDir || str_starts_with($requestPath, $appDir.'/'));
    $suffix = $insideApp ? substr($requestPath, strlen($appDir)) : $requestPath;
    $query = parse_url($requestUri, PHP_URL_QUERY);
    $_SERVER['REQUEST_URI'] = $scriptDir.'/'.ltrim($suffix, '/').(is_string($query) && $query !== '' ? '?'.$query : '');
}

// Determine if the application is in maintenance mode...
if (file_exists($maintenance = __DIR__.'/../storage/framework/maintenance.php')) {
    require $maintenance;
}

// Register the Composer autoloader...
require __DIR__.'/../vendor/autoload.php';

// Bootstrap Laravel and handle the request...
/** @var Application $app */
$app = require_once __DIR__.'/../bootstrap/app.php';

$app->handleRequest(Request::capture());
