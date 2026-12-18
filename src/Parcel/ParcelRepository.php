<?php

declare(strict_types=1);

namespace App\Parcel;

use PDO;

/**
 * SQL dotazy nad parcelami a katastrálními územími.
 *
 * Data jsou uložená v S-JTSK (EPSG:5514). Vstupní souřadnice z mapy (WGS84,
 * EPSG:4326) se transformují do 5514 - transformuje se dotaz, ne sloupec
 * v tabulce, aby šlo použít prostorový index. Výstup se převádí do 4326
 * pro GeoJSON (6 desetinných míst ≈ 0,1 m)
 */
final class ParcelRepository
{
    private const GEOJSON_DECIMALS = 6;

    public function __construct(private readonly PDO $pdo)
    {
    }

    /**
     * Hranice všech katastrálních území jako GeoJSON FeatureCollection
     */
    public function katastralniUzemiGeoJson(float $simplifyMeters = 5.0): string
    {
        $sql = <<<'SQL'
            SELECT json_build_object(
                'type', 'FeatureCollection',
                'features', COALESCE(json_agg(json_build_object(
                    'type', 'Feature',
                    'id', ku.kod,
                    'geometry', ST_AsGeoJSON(
                        ST_Transform(ST_SimplifyPreserveTopology(ku.geom, :tolerance::float8), 4326),
                        :decimals::int
                    )::json,
                    'properties', json_build_object('kod', ku.kod, 'nazev', ku.nazev)
                )), '[]'::json)
            )
            FROM katastr.katastralni_uzemi ku
            SQL;

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute([
            'tolerance' => $simplifyMeters,
            'decimals'  => self::GEOJSON_DECIMALS,
        ]);

        return (string) $stmt->fetchColumn();
    }

    /**
     * Parcely zasahující do výřezu mapy jako GeoJSON FeatureCollection
     */
    public function parcelyVeVyrezuGeoJson(BoundingBox $bbox, int $limit): string
    {
        $sql = <<<'SQL'
            WITH vyrez AS (
                SELECT ST_Transform(
                    ST_MakeEnvelope(:min_lon::float8, :min_lat::float8, :max_lon::float8, :max_lat::float8, 4326),
                    5514
                ) AS geom
            )
            SELECT json_build_object(
                'type', 'FeatureCollection',
                'features', COALESCE(json_agg(f.feature), '[]'::json)
            )
            FROM (
                SELECT json_build_object(
                    'type', 'Feature',
                    'id', p.id,
                    'geometry', ST_AsGeoJSON(ST_Transform(p.geom, 4326), :decimals::int)::json,
                    'properties', json_build_object('druh_pozemku_kod', p.druh_pozemku_kod)
                ) AS feature
                FROM katastr.parcela p, vyrez
                WHERE ST_Intersects(p.geom, vyrez.geom)
                LIMIT :limit::int
            ) f
            SQL;

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute([
            'min_lon'  => $bbox->minLon,
            'min_lat'  => $bbox->minLat,
            'max_lon'  => $bbox->maxLon,
            'max_lat'  => $bbox->maxLat,
            'decimals' => self::GEOJSON_DECIMALS,
            'limit'    => $limit,
        ]);

        return (string) $stmt->fetchColumn();
    }

    /**
     * Detail parcely, která obsahuje zadaný bod (WGS84). Null, pokud tam žádná není
     *
     * @return array<string, mixed>|null
     */
    public function detailVBode(float $lon, float $lat): ?array
    {
        $sql = <<<'SQL'
            SELECT p.id,
                   p.druh_cislovani_kod,
                   p.kmenove_cislo,
                   p.pododdeleni_cisla,
                   p.vymera_parcely,
                   dp.nazev  AS druh_pozemku,
                   zv.nazev  AS zpusob_vyuziti,
                   ku.kod    AS katastralni_uzemi_kod,
                   ku.nazev  AS katastralni_uzemi,
                   ST_AsGeoJSON(ST_Transform(p.geom, 4326), :decimals::int) AS geometry
            FROM katastr.parcela p
            JOIN katastr.katastralni_uzemi ku ON ku.kod = p.katastralni_uzemi_kod
            JOIN katastr.druh_pozemku dp ON dp.kod = p.druh_pozemku_kod
            LEFT JOIN katastr.zpusob_vyuziti zv ON zv.kod = p.zpusob_vyuziti_kod
            WHERE ST_Intersects(
                p.geom,
                ST_Transform(ST_SetSRID(ST_MakePoint(:lon::float8, :lat::float8), 4326), 5514)
            )
            LIMIT 1
            SQL;

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute([
            'lon'      => $lon,
            'lat'      => $lat,
            'decimals' => self::GEOJSON_DECIMALS,
        ]);

        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        return $row === false ? null : $row;
    }
}
