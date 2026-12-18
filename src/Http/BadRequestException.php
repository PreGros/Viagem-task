<?php

declare(strict_types=1);

namespace App\Http;

use RuntimeException;

/** Neplatný vstup od klienta - HTTP 400 */
final class BadRequestException extends RuntimeException
{
}
