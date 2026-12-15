<?php

/**
 * Serves the API from the website's own origin: www.freightmove.au/api/...
 *
 * Why this exists: HostPapa's Imunify360 puts a JavaScript bot check ("One
 * moment, please...") in front of every site on the account. A visitor's
 * browser passes it once when it loads the website and gets a cookie for that
 * host. But the app called the API on a different host, api.freightmove.au,
 * and those calls could never pass: a cross-origin request first sends a CORS
 * preflight, browsers never attach cookies to it, and it cannot run the
 * check's JavaScript. So the preflight got the challenge page, the browser
 * saw no Access-Control-Allow-Origin header, and every login failed with
 * "Could not reach the API".
 *
 * On the same origin there is no preflight and the visitor's pass cookie goes
 * with every request, so the bot check is satisfied the same way the page was.
 *
 * public_html/.htaccess sends /api/* here. This file only boots the same
 * Laravel application the api subdomain serves — it adds no routes and no
 * logic of its own. It is a copy of api/public/index.php with the application
 * path pointed at the sibling folder from docs/13 §B.1:
 *
 *   /home/USER/public_html/api-gateway.php   <- this file
 *   /home/USER/api.freightmove.au/           <- the Laravel application
 */

use Illuminate\Foundation\Application;
use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

$app = dirname(__DIR__).'/api.freightmove.au';

if (! is_file($app.'/vendor/autoload.php')) {
    // Fail as JSON, so the app shows a real message instead of parsing HTML.
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode([
        'success' => false,
        'message' => 'API gateway: the Laravel application was not found next to public_html.',
    ]);
    exit;
}

// Determine if the application is in maintenance mode...
if (file_exists($maintenance = $app.'/storage/framework/maintenance.php')) {
    require $maintenance;
}

// Register the Composer autoloader...
require $app.'/vendor/autoload.php';

// Bootstrap Laravel and handle the request...
/** @var Application $laravel */
$laravel = require_once $app.'/bootstrap/app.php';

$laravel->handleRequest(Request::capture());
