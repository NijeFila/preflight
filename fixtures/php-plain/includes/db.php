<?php
$host = getenv('DB_HOST') ?: 'localhost';
$name = getenv('DB_NAME') ?: 'roastery';
$user = getenv('DB_USER') ?: 'roastery';
$pass = getenv('DB_PASS') ?: '';

$dsn = "mysql:host=$host;dbname=$name;charset=utf8mb4";

$pdo = new PDO($dsn, $user, $pass, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);
