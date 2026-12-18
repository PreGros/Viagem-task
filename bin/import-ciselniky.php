<?php

declare(strict_types=1);

/**
 * Import číselníků druhů pozemku a způsobů využití pozemku
 * ze speciálního VFR číselníků RÚIAN (soubor *_ST_UCIS.xml).
 *
 * Použití: php bin/import-ciselniky.php data/<datum>_ST_UCIS.xml
 *
 * Idempotentní
 */

/** Jmenný prostor */
const NS_VFC = 'urn:cz:isvs:ruian:schemas:VFCiselnikyTypy:v1';

/** Cílová tabulka - název elementu záznamu v XML */
const CODE_LISTS = [
    'druh_pozemku'   => 'DruhPozemku',
    'zpusob_vyuziti' => 'ZpusobVyuzitiPozemku',
];

function env(string $name): string
{
    $value = getenv($name);
    if ($value === false || $value === '') {
        throw new RuntimeException("Chybí proměnná prostředí {$name}");
    }

    return $value;
}

function connect(): PDO
{
    $dsn = sprintf(
        'pgsql:host=%s;port=%s;dbname=%s',
        env('DB_HOST'),
        env('DB_PORT'),
        env('DB_NAME'),
    );

    return new PDO($dsn, env('DB_USER'), env('DB_PASSWORD'), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    ]);
}

/**
 * @return list<array{kod: int, nazev: string}>
 */
function readCodeList(SimpleXMLElement $xml, string $element): array
{
    $rows = [];
    foreach ($xml->xpath("//vfc:{$element}") as $node) {
        $fields = $node->children(NS_VFC);
        $rows[] = [
            'kod'   => (int) $fields->Kod,
            'nazev' => trim((string) $fields->Nazev),
        ];
    }

    return $rows;
}

/**
 * @param list<array{kod: int, nazev: string}> $rows
 */
function upsert(PDO $pdo, string $table, array $rows): void
{
    $stmt = $pdo->prepare(
        "INSERT INTO katastr.{$table} (kod, nazev)
         VALUES (:kod, :nazev)
         ON CONFLICT (kod) DO UPDATE SET nazev = EXCLUDED.nazev"
    );

    foreach ($rows as $row) {
        $stmt->execute($row);
    }
}

// --- main ---

$path = $argv[1] ?? null;
if ($path === null || !is_file($path)) {
    fwrite(STDERR, "Použití: php bin/import-ciselniky.php <cesta k *_ST_UCIS.xml>\n");
    exit(1);
}

$xml = simplexml_load_file($path);
if ($xml === false) {
    fwrite(STDERR, "Soubor {$path} nejde načíst jako XML\n");
    exit(1);
}
$xml->registerXPathNamespace('vfc', NS_VFC);

$pdo = connect();
$pdo->beginTransaction();

try {
    foreach (CODE_LISTS as $table => $element) {
        $rows = readCodeList($xml, $element);
        upsert($pdo, $table, $rows);
        printf("%s: %d záznamů\n", $table, count($rows));
    }
    $pdo->commit();
} catch (Throwable $e) {
    $pdo->rollBack();
    fwrite(STDERR, "Import selhal: {$e->getMessage()}\n");
    exit(1);
}