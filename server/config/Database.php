<?php

// Production copy: settings come from server/.env, with the local defaults as fallback.
$env = static fn(string $key, string $default) => (isset($_ENV[$key]) && $_ENV[$key] !== '') ? $_ENV[$key] : (getenv($key) ?: $default);

return [

    'host' => $env('DB_HOST', 'localhost'),

    'port' => $env('DB_PORT', '3306'),

    'database' => $env('DB_NAME', 'gamemall'),

    'username' => $env('DB_USER', 'root'),

    'password' => $_ENV['DB_PASSWORD'] ?? (getenv('DB_PASSWORD') ?: ''),

    'charset' => 'utf8mb4'

];
