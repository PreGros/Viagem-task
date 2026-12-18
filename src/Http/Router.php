<?php

declare(strict_types=1);

namespace App\Http;

/**
 * Minimální router: přesná shoda metody a cesty -> handler
 *
 * Parametry se předávají přes query string, takže dynamické segmenty
 * v cestě (např. /parcely/{id}) zatím nejsou potřeba
 */
final class Router
{
    /** @var array<string, array<string, callable(array<string, mixed>): JsonResponse>> */
    private array $routes = [];

    /**
     * @param callable(array<string, mixed>): JsonResponse $handler
     */
    public function get(string $path, callable $handler): void
    {
        $this->routes['GET'][$path] = $handler;
    }

    /**
     * @param array<string, mixed> $query
     */
    public function dispatch(string $method, string $path, array $query): JsonResponse
    {
        $handler = $this->routes[$method][$path] ?? null;

        if ($handler === null) {
            $allowed = array_keys(array_filter(
                $this->routes,
                static fn (array $paths): bool => isset($paths[$path]),
            ));

            return $allowed === []
                ? JsonResponse::error(404, 'Nenalezeno')
                : JsonResponse::error(405, 'Metoda není povolena');
        }

        try {
            return $handler($query);
        } catch (BadRequestException $e) {
            return JsonResponse::error(400, $e->getMessage());
        }
    }
}
