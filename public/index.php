<?php

declare(strict_types=1);

require __DIR__ . '/../vendor/autoload.php';

use App\Database;

header('Content-Type: application/json; charset=utf-8');

$pdo = Database::connect();
$count = (int) $pdo->query('SELECT count(*) FROM katastr.parcela')->fetchColumn();

echo json_encode(['status' => 'ok', 'parcel' => $count], JSON_THROW_ON_ERROR);