<?php

declare(strict_types=1);

namespace App\Parcel;

use App\Http\BadRequestException;

/** Obdélník výřezu mapy ve WGS84 (stupně) */
final class BoundingBox
{
    public function __construct(
        public readonly float $minLon,
        public readonly float $minLat,
        public readonly float $maxLon,
        public readonly float $maxLat,
    ) {
        if ($minLon >= $maxLon || $minLat >= $maxLat) {
            throw new BadRequestException('bbox: minimum musí být menší než maximum');
        }
        if ($minLon < -180 || $maxLon > 180 || $minLat < -90 || $maxLat > 90) {
            throw new BadRequestException('bbox: souřadnice mimo rozsah WGS84');
        }
    }

    /** Z řetězce "minLon,minLat,maxLon,maxLat" */
    public static function fromString(string $value): self
    {
        $parts = explode(',', $value);
        if (count($parts) !== 4) {
            throw new BadRequestException('bbox: očekávány 4 čísla oddělená čárkou');
        }

        $numbers = [];
        foreach ($parts as $part) {
            $number = filter_var(trim($part), FILTER_VALIDATE_FLOAT);
            if ($number === false) {
                throw new BadRequestException('bbox: neplatné číslo');
            }
            $numbers[] = $number;
        }

        return new self(...$numbers);
    }

    public function widthDegrees(): float
    {
        return $this->maxLon - $this->minLon;
    }

    public function heightDegrees(): float
    {
        return $this->maxLat - $this->minLat;
    }
}
