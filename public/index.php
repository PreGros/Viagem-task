<?php

declare(strict_types=1);

require __DIR__ . '/../vendor/autoload.php';

use App\Database;
use App\Http\JsonResponse;
use App\Http\Router;
use App\Parcel\ParcelController;
use App\Parcel\ParcelRepository;

try {
    $controller = new ParcelController(new ParcelRepository(Database::connect()));

    $router = new Router();
    $router->get('/api/katastralni-uzemi', static fn (): JsonResponse => $controller->katastralniUzemi());
    $router->get('/api/parcely', static fn (array $q): JsonResponse => $controller->veVyrezu($q));
    $router->get('/api/parcely/bod', static fn (array $q): JsonResponse => $controller->vBode($q));

    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $response = $router->dispatch($_SERVER['REQUEST_METHOD'] ?? 'GET', $path, $_GET);
} catch (Throwable $e) {
    // Detail chyby jen do logu, klientovi obecná hláška (neprozrazovat SQL, cesty…).
    error_log((string) $e);
    $response = JsonResponse::error(500, 'Interní chyba serveru');
}

$response->send();