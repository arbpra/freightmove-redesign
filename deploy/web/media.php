<?php

/**
 * Serves load photos from the website's own origin: /media.php?p=loads/212/x.jpg
 *
 * Why this exists: photo URLs are built from the API's APP_URL, so they point
 * at api.freightmove.au/storage/... — and HostPapa's Imunify360 answers that
 * host with a JavaScript bot check. A browser loading an <img> cannot run it,
 * and holds no pass cookie for that host (it passed the check on www), so
 * every photo came back as the challenge page and showed as a broken image.
 * This is the same problem api-gateway.php solves for the API itself.
 *
 * Why a .php URL rather than a rewrite of /storage/*.jpg: HostPapa's front
 * server answers requests for image extensions itself, without consulting
 * .htaccess, so a rewrite for a URL ending in .jpg never runs. A URL ending in
 * .php is always handed to PHP.
 *
 * The app rewrites photo URLs to this form as API responses arrive; see
 * web/src/app/core/interceptors/media-url.interceptor.ts.
 *
 * Only load photos are served: the `loads/` folder of the API's public disk,
 * image types only. Carrier verification documents live on a private disk and
 * are unreachable from here by construction, and the resolved path is checked
 * to stay inside that folder whatever the request says.
 *
 *   /home/USER/public_html/media.php                           <- this file
 *   /home/USER/api.freightmove.au/public/storage/loads/...     <- the photos
 */

const TYPES = [
    'jpg' => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    'webp' => 'image/webp',
    'gif' => 'image/gif',
];

function fail(int $status, string $message): never
{
    http_response_code($status);
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: no-store');
    echo $message;
    exit;
}

if (! in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', ['GET', 'HEAD'], true)) {
    fail(405, 'Method not allowed.');
}

$path = ltrim((string) ($_GET['p'] ?? ''), '/');

// loads/<id>/<file>.<image extension>, nothing else: no "..", no other folder.
if (! preg_match('#^loads/\d+/[A-Za-z0-9_.-]+\.([A-Za-z]+)$#', $path, $match)
    || str_contains($path, '..')
    || ! isset(TYPES[strtolower($match[1])])) {
    fail(404, 'Photo not found.');
}

$root = realpath(dirname(__DIR__).'/api.freightmove.au/public/storage/loads');

if ($root === false) {
    fail(500, 'Media gateway: the photo folder was not found next to public_html.');
}

$file = realpath($root.'/'.substr($path, strlen('loads/')));

// Belt and braces: the resolved file must still be inside the photo folder.
if ($file === false || ! is_file($file) || ! str_starts_with($file, $root.DIRECTORY_SEPARATOR)) {
    fail(404, 'Photo not found.');
}

// Stored names are random hashes and a replaced photo gets a new name, so the
// same URL always means the same bytes.
header('Content-Type: '.TYPES[strtolower($match[1])]);
header('Content-Length: '.filesize($file));
header('Cache-Control: public, max-age=31536000, immutable');
header('X-Content-Type-Options: nosniff');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
    readfile($file);
}
