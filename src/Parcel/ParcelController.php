<?php

declare(strict_types=1);

namespace App\Parcel;

use App\Http\BadRequestException;
use App\Http\JsonResponse;

/**
 * HTTP endpointy nad parcelami: validace vstupu -> repository -> odpověď.
 */
final class ParcelController
{
    /** Nejvíc parcel v jedné odpovědi - pojistka proti příliš velkému výřezu */
    private const MAX_PARCEL = 5000;

    /**
     * Největší povolený výřez ve stupních (prý cca 3,5 × 3,3 km v okolí Jičína)
     * Frontend parcely načítá až od určitého zoomu, pojistka
     */
    private const MAX_BBOX_DEGREES = 0.05;

    public function __construct(private readonly ParcelRepository $repository)
    {
    }

    /** GET /api/katastralni-uzemi */
    public function katastralniUzemi(): JsonResponse
    {
        return JsonResponse::geoJson($this->repository->katastralniUzemiGeoJson());
    }

    /**
     * GET /api/parcely?bbox=minLon,minLat,maxLon,maxLat
     *
     * @param array<string, mixed> $query
     */
    public function veVyrezu(array $query): JsonResponse
    {
        $bbox = BoundingBox::fromString(self::requireString($query, 'bbox'));

        if ($bbox->widthDegrees() > self::MAX_BBOX_DEGREES || $bbox->heightDegrees() > self::MAX_BBOX_DEGREES) {
            throw new BadRequestException('bbox: výřez je příliš velký, přibližte mapu');
        }

        return JsonResponse::geoJson(
            $this->repository->parcelyVeVyrezuGeoJson($bbox, self::MAX_PARCEL),
        );
    }

    /**
     * GET /api/parcely/bod?lon=..&lat=..
     *
     * @param array<string, mixed> $query
     */
    public function vBode(array $query): JsonResponse
    {
        $lon = self::requireFloat($query, 'lon');
        $lat = self::requireFloat($query, 'lat');

        $row = $this->repository->detailVBode($lon, $lat);
        if ($row === null) {
            return JsonResponse::error(404, 'V tomto místě není žádná parcela');
        }

        $pododdeleni = $row['pododdeleni_cisla'] === null ? null : (int) $row['pododdeleni_cisla'];

        return JsonResponse::fromData([
            'type'     => 'Feature',
            'id'       => (int) $row['id'],
            'geometry' => json_decode((string) $row['geometry'], true, 512, JSON_THROW_ON_ERROR),
            'properties' => [
                'cislo' => ParcelNumber::format(
                    (int) $row['druh_cislovani_kod'],
                    (int) $row['kmenove_cislo'],
                    $pododdeleni,
                ),
                'druh_parcely'      => (int) $row['druh_cislovani_kod'] === ParcelNumber::DRUH_STAVEBNI
                    ? 'stavební'
                    : 'pozemková',
                'vymera_m2'         => (int) $row['vymera_parcely'],
                'druh_pozemku'      => $row['druh_pozemku'],
                'zpusob_vyuziti'    => $row['zpusob_vyuziti'],
                'katastralni_uzemi' => [
                    'kod'   => (int) $row['katastralni_uzemi_kod'],
                    'nazev' => $row['katastralni_uzemi'],
                ],
            ],
        ]);
    }

    /** @param array<string, mixed> $query */
    private static function requireString(array $query, string $name): string
    {
        $value = $query[$name] ?? null;
        if (!is_string($value) || $value === '') {
            throw new BadRequestException("Chybí parametr {$name}");
        }

        return $value;
    }

    /** @param array<string, mixed> $query */
    private static function requireFloat(array $query, string $name): float
    {
        $value = filter_var(self::requireString($query, $name), FILTER_VALIDATE_FLOAT);
        if ($value === false) {
            throw new BadRequestException("Parametr {$name} musí být číslo");
        }

        return $value;
    }
}
