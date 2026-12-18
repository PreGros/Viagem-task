<?php

declare(strict_types=1);

namespace App\Http;

/**
 * HTTP odpověď s JSON tělem
 *
 * Tělo se drží jako hotový řetězec: GeoJSON skládá přímo PostGIS a PHP ho jen přeposílá
 */
final class JsonResponse
{
    public function __construct(
        public readonly string $body,
        public readonly int $status = 200,
        public readonly string $contentType = 'application/json',
    ) {
    }

    /** Odpověď z PHP pole/objektu */
    public static function fromData(mixed $data, int $status = 200): self
    {
        return new self(
            json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            $status,
        );
    }

    /** Odpověď z hotového GeoJSON řetězce (např. z PostGIS) */
    public static function geoJson(string $geoJson): self
    {
        return new self($geoJson, 200, 'application/geo+json');
    }

    public static function error(int $status, string $message): self
    {
        return self::fromData(['error' => $message], $status);
    }

    public function send(): void
    {
        http_response_code($this->status);
        header("Content-Type: {$this->contentType}; charset=utf-8");
        echo $this->body;
    }
}
