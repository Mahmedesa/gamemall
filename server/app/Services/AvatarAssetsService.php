<?php

namespace App\Services;

use RuntimeException;

/**
 * Shared 3D files for the web (parity doc, Part C): the two avatar bodies,
 * their measurement files and the built-in garments, hosted once under
 * server/upload/avatars/v<version>/ by cli/publish_avatar_assets.php.
 *
 * A new version is a new folder, so browser caches are always safe.
 */
class AvatarAssetsService
{
    public const BASE_DIR = 'upload/avatars';

    /**
     * GET /api/avatar/assets
     */
    public function current(): array
    {
        $version = $this->currentVersion();

        if ($version === null) {
            throw new RuntimeException(
                'Avatar assets are not published yet (run server/cli/publish_avatar_assets.php)',
                404
            );
        }

        $dir = TryOnService::serverRoot() . '/' . self::BASE_DIR . '/v' . $version;
        $manifest = json_decode((string) @file_get_contents($dir . '/manifest.json'), true);

        if (!is_array($manifest)) {
            throw new RuntimeException('Avatar assets v' . $version . ' have no manifest.json', 404);
        }

        $manifest['version'] = $version;

        return $manifest;
    }

    /**
     * AVATAR_ASSETS_VERSION in .env pins a version; otherwise the highest
     * v<N> folder that has a manifest wins.
     */
    private function currentVersion(): ?int
    {
        $pinned = $_ENV['AVATAR_ASSETS_VERSION'] ?? getenv('AVATAR_ASSETS_VERSION');

        if ($pinned !== false && $pinned !== null && $pinned !== '' && ctype_digit((string) $pinned)) {
            return (int) $pinned;
        }

        $best = null;

        foreach (glob(TryOnService::serverRoot() . '/' . self::BASE_DIR . '/v*', GLOB_ONLYDIR) ?: [] as $path) {
            $name = basename($path);

            if (preg_match('/^v(\d+)$/', $name, $m) && is_file($path . '/manifest.json')) {
                $best = max($best ?? 0, (int) $m[1]);
            }
        }

        return $best;
    }
}
