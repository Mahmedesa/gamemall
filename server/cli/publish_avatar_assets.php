<?php

/**
 * Publishes the shared avatar files for the web (parity doc, Part C).
 *
 *     php server/cli/publish_avatar_assets.php --from "D:/UnityProjects/XcityMall3D/Assets/Resources/Avatars" --version 1
 *
 * Copies from the app's Unity Resources/Avatars folder into
 * server/upload/avatars/v<version>/:
 *   XCityBody_Male.glb, XCityBody_Female.glb      the two bodies
 *   XCityBody_*_measure.json                      base cm + cm per shape key
 *   Garments/XCityGarment_*.glb                   default outfits, shoes, try-on templates
 *                                                 and the built-in product garments (p_*)
 *   Hair/XCityHair_*.glb                          hair styles
 *   Garments/product_map.txt                      product name words → garment key
 * and writes manifest.json (served by GET /api/avatar/assets) with the
 * SHA-256 of every file, so anyone can check that the web, the app and the
 * try-on worker use byte-identical bodies.
 *
 * Rule: if the bodies ever change, publish a NEW version and rebuild every
 * product garment. Never overwrite an existing version folder.
 */

require __DIR__ . '/bootstrap.php';

use App\Services\AvatarAssetsService;
use App\Services\TryOnService;

$opts = getopt('', ['from:', 'version:', 'force']);
$from = rtrim(str_replace('\\', '/', (string) ($opts['from'] ?? '')), '/');
$version = (string) ($opts['version'] ?? '');

if ($from === '' || !ctype_digit($version) || (int) $version < 1) {
    fwrite(STDERR, "usage: php publish_avatar_assets.php --from <Unity Resources/Avatars folder> --version <N> [--force]\n");
    exit(2);
}

$dest = TryOnService::serverRoot() . '/' . AvatarAssetsService::BASE_DIR . '/v' . $version;
$rel = AvatarAssetsService::BASE_DIR . '/v' . $version;

if (is_dir($dest) && !isset($opts['force'])) {
    fwrite(STDERR, "{$rel} already exists. Publish a new version instead (or --force to rewrite it).\n");
    exit(1);
}

$bodies = ['m' => 'XCityBody_Male', 'f' => 'XCityBody_Female'];
$manifest = ['bodies' => [], 'measure' => [], 'garments' => [], 'hair' => [], 'product_map' => null, 'sha256' => []];

if (!is_dir($dest) && !mkdir($dest, 0755, true)) {
    fwrite(STDERR, "cannot create {$dest}\n");
    exit(1);
}

$copy = function (string $src, string $name) use ($dest, $rel, &$manifest): string {
    if (!copy($src, $dest . '/' . $name)) {
        fwrite(STDERR, "copy failed: {$src}\n");
        exit(1);
    }

    $manifest['sha256'][$name] = hash_file('sha256', $dest . '/' . $name);
    cli_log('  ' . $name . ' (' . round(filesize($dest . '/' . $name) / 1048576, 1) . ' MB)');

    return $rel . '/' . $name;
};

foreach ($bodies as $g => $base) {
    foreach ([$base . '.glb' => 'bodies', $base . '_measure.json' => 'measure'] as $file => $key) {
        if (!is_file($from . '/' . $file)) {
            fwrite(STDERR, "missing {$from}/{$file}\n");
            exit(1);
        }

        $manifest[$key][$g] = $copy($from . '/' . $file, $file);
    }
}

foreach (glob($from . '/Garments/XCityGarment_*.glb') ?: [] as $file) {
    $manifest['garments'][] = $copy($file, basename($file));
}

foreach (glob($from . '/Hair/XCityHair_*.glb') ?: [] as $file) {
    $manifest['hair'][] = $copy($file, basename($file));
}

if (is_file($from . '/Garments/product_map.txt')) {
    $manifest['product_map'] = $copy($from . '/Garments/product_map.txt', 'product_map.txt');
}

$manifest['published_at'] = date('c');

file_put_contents(
    $dest . '/manifest.json',
    json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)
);

cli_log("published {$rel}: 2 bodies, " . count($manifest['garments']) . ' garments, ' . count($manifest['hair']) . ' hair styles');
cli_log('GET /api/avatar/assets now returns version ' . $version . ' (unless AVATAR_ASSETS_VERSION pins another)');
