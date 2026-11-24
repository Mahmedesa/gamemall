<?php

declare(strict_types=1);

// Run this script from CLI only.
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("CLI access only.\n");
}

require_once __DIR__ . '/vendor/autoload.php';

use App\Core\Database;
use Dotenv\Dotenv;

try {
    // Load the server environment.
    Dotenv::createImmutable(__DIR__)->safeLoad();

    $db = Database::connection();

    $getID3 = new \getID3();

    // Repair the two existing tracks only.
    $trackIds = [1, 2];

    $select = $db->prepare("
        SELECT track_id, title, file_path
        FROM audio_tracks
        WHERE track_id = ?
        LIMIT 1
    ");

    $update = $db->prepare("
        UPDATE audio_tracks
        SET duration = ?
        WHERE track_id = ?
    ");

    $audioRoot = realpath(__DIR__ . '/upload/audio');

    if ($audioRoot === false) {
        throw new RuntimeException(
            'Audio upload directory was not found.'
        );
    }

    foreach ($trackIds as $trackId) {
        $select->execute([$trackId]);
        $track = $select->fetch(PDO::FETCH_ASSOC);

        if (!$track) {
            echo "Track {$trackId}: not found. Skipped.\n";
            continue;
        }

        $relativePath = (string) $track['file_path'];

        if (
            strpos($relativePath, 'upload/audio/') !== 0 ||
            strpos($relativePath, '..') !== false
        ) {
            echo "Track {$trackId}: invalid file path. Skipped.\n";
            continue;
        }

        $absolutePath = __DIR__ . DIRECTORY_SEPARATOR
            . str_replace('/', DIRECTORY_SEPARATOR, $relativePath);

        $realFile = realpath($absolutePath);

        if (
            $realFile === false ||
            !is_file($realFile) ||
            !is_readable($realFile) ||
            !str_starts_with(
                $realFile,
                $audioRoot . DIRECTORY_SEPARATOR
            )
        ) {
            echo "Track {$trackId}: audio file missing or unreadable. Skipped.\n";
            continue;
        }

        $info = $getID3->analyze($realFile);

        $seconds = $info['playtime_seconds'] ?? null;

        if (
            !is_numeric($seconds) ||
            !is_finite((float) $seconds) ||
            (float) $seconds <= 0
        ) {
            echo "Track {$trackId}: could not extract duration. Skipped.\n";
            continue;
        }

        $duration = (int) round((float) $seconds);

        if ($duration <= 0) {
            echo "Track {$trackId}: invalid duration. Skipped.\n";
            continue;
        }

        $update->execute([$duration, $trackId]);

        printf(
            "Updated track %d - %s: %d seconds (%02d:%02d)\n",
            $trackId,
            $track['title'],
            $duration,
            intdiv($duration, 60),
            $duration % 60
        );
    }

    echo "\nFinished.\n";

} catch (Throwable $e) {
    fwrite(
        STDERR,
        "ERROR: " . $e->getMessage() . "\n"
    );

    exit(1);
}
