<?php

return [
    'host' => $_ENV['MAIL_HOST'] ?? '',
    'port' => (int) ($_ENV['MAIL_PORT'] ?? 0),
    'user' => $_ENV['MAIL_USER'] ?? '',
    'password' => $_ENV['MAIL_PASSWORD'] ?? '',
    'from' => $_ENV['MAIL_FROM'] ?? '',
    'app_url' => rtrim($_ENV['APP_URL'] ?? '', '/'),
];
