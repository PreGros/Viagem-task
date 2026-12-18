<?php

declare(strict_types=1);

namespace App\Parcel;

/**
 * Zobrazované číslo parcely podle katastru:
 *   "st. 7882"   – stavební parcela (druh číslování 1)
 *   "1854/42"    – pozemková parcela s pododdělením (druh číslování 2)
 *
 * Prefix "st." určuje výhradně druh číslování, ne druh pozemku
 * v k.ú. s jedinou číselnou řadou jsou všechny parcely pozemkové
 */
final class ParcelNumber
{
    public const DRUH_STAVEBNI = 1;
    public const DRUH_POZEMKOVA = 2;

    public static function format(int $druhCislovani, int $kmenoveCislo, ?int $pododdeleni): string
    {
        $cislo = (string) $kmenoveCislo;

        if ($pododdeleni !== null) {
            $cislo .= '/' . $pododdeleni;
        }

        return $druhCislovani === self::DRUH_STAVEBNI ? 'st. ' . $cislo : $cislo;
    }
}
