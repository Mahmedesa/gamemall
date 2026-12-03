<?php

/**
 * XCity try-on worker (parity doc, Part A4).
 *
 * Takes the oldest product with tryon_status = 'queued', builds its 3D
 * garment files with tools/tryon3d (product3d.py) and stores them under
 * server/upload/tryon/<product id>/v<version>/.
 *
 * Run it every minute from cron (Linux) or Task Scheduler (Windows):
 *
 *     * * * * * php /path/to/server/cli/tryon_worker.php >> /var/log/xcity-tryon.log 2>&1
 *
 * Each run does at most one build, so overlapping runs only add parallel
 * builds up to TRYON_MAX_RUNNING (default 1; use 1 per 2 CPU cores).
 *
 * .env settings (all optional):
 *   TRYON_RUNNER        docker (default) | python
 *   TRYON_DOCKER_IMAGE  image built from tools/tryon3d/Dockerfile (default xcity-tryon)
 *   TRYON_PYTHON        python with bpy, for TRYON_RUNNER=python (default python3)
 *   TRYON_SCRIPT        path to product3d.py, for TRYON_RUNNER=python
 *   TRYON_MAX_RUNNING   parallel builds allowed (default 1)
 *   TRYON_TIMEOUT_MIN   a running build older than this is re-queued (default 30)
 *   TRYON_AUTO_APPROVE  1 = skip review, a successful build goes straight to ready (default 0)
 *
 * Options:  --dry-run   print the command for the next queued product, change nothing
 */

require __DIR__ . '/bootstrap.php';

use App\Core\Database;
use App\Services\TryOnService;

$dryRun = in_array('--dry-run', $argv, true);

if (!TryOnService::enabled()) {
    cli_log('tryon columns missing: apply ' . TryOnService::MIGRATION);
    exit(1);
}

$db = Database::connection();
$server = TryOnService::serverRoot();
$timeoutMin = max(5, (int) cli_env('TRYON_TIMEOUT_MIN', '30'));
$maxRunning = max(1, (int) cli_env('TRYON_MAX_RUNNING', '1'));
$autoApprove = cli_env('TRYON_AUTO_APPROVE', '0') === '1';

// 1) crash recovery: a build that has been "running" too long goes back to the queue
$requeued = $db->prepare(
    "UPDATE shop_vendors_products SET tryon_status = 'queued' " .
    "WHERE tryon_status = 'running' AND tryon_queued_at < (NOW() - INTERVAL ? MINUTE)"
);
$requeued->execute([$timeoutMin]);

if ($requeued->rowCount() > 0) {
    cli_log('re-queued ' . $requeued->rowCount() . ' stuck build(s)');
}

// 2) capacity
$running = (int) $db->query(
    "SELECT COUNT(*) FROM shop_vendors_products WHERE tryon_status = 'running'"
)->fetchColumn();

if ($running >= $maxRunning) {
    cli_log("{$running} build(s) running, limit {$maxRunning}: nothing to do");
    exit(0);
}

// 3) claim the oldest queued product (the conditional UPDATE makes the claim safe between runs)
$product = null;

for ($attempt = 0; $attempt < 3 && $product === null; $attempt++) {
    $next = $db->query(
        "SELECT * FROM shop_vendors_products WHERE tryon_status = 'queued' " .
        'ORDER BY tryon_queued_at ASC, product_id ASC LIMIT 1'
    )->fetch();

    if (!$next) {
        cli_log('queue empty');
        exit(0);
    }

    if ($dryRun) {
        $product = $next;
        break;
    }

    $claim = $db->prepare(
        "UPDATE shop_vendors_products SET tryon_status = 'running', tryon_queued_at = NOW() " .
        "WHERE product_id = ? AND tryon_status = 'queued'"
    );
    $claim->execute([$next['product_id']]);

    if ($claim->rowCount() === 1) {
        $product = $next;
    }
}

if ($product === null) {
    cli_log('another worker took the queued products');
    exit(0);
}

$id = (int) $product['product_id'];
$version = (int) $product['tryon_version'] + 1;
$relOut = 'upload/tryon/' . $id . '/v' . $version;
$absOut = $server . '/' . $relOut;

$finish = function (array $fields) use ($db, $id): void {
    $sets = [];

    foreach (array_keys($fields) as $column) {
        $sets[] = "{$column} = :{$column}";
    }

    $fields['product_id'] = $id;
    $db->prepare(
        'UPDATE shop_vendors_products SET ' . implode(', ', $sets) . ' WHERE product_id = :product_id'
    )->execute($fields);
};

// image is stored relative to the server folder (upload/products/x.jpg);
// some seeded databases keep it under public/ instead
$image = ltrim((string) ($product['image'] ?? ''), '/');
$photo = null;

if ($image !== '' && !str_contains($image, '..') && !preg_match('#^[a-z]+://#i', $image)) {
    foreach ([$image, 'public/' . $image] as $candidate) {
        if (is_file($server . '/' . $candidate)) {
            $photo = $candidate;
            break;
        }
    }
}

if ($photo === null) {
    cli_log("product {$id}: no photo on disk ({$image})");

    if (!$dryRun) {
        $finish(['tryon_status' => 'failed', 'tryon_error' => 'The product has no photo to build from']);
    }

    exit(0);
}
$name = trim(($product['product_name_en'] ?? '') . ' ' . ($product['product_name_ar'] ?? ''));
$type = $product['tryon_type'] ?? null;

if (!$dryRun && !is_dir($absOut) && !mkdir($absOut, 0755, true) && !is_dir($absOut)) {
    $finish(['tryon_status' => 'failed', 'tryon_error' => 'Could not create the output folder']);
    exit(1);
}

$toolArgs = function (string $root) use ($photo, $name, $type, $id, $version, $relOut): array {
    $args = ['--photo', $root . '/' . $photo, '--name', $name];

    if ($type) {
        $args[] = '--type';
        $args[] = $type;
    }

    return array_merge($args, ['--id', (string) $id, '--version', (string) $version, '--out', $root . '/' . $relOut, '--preview']);
};

if (cli_env('TRYON_RUNNER', 'docker') === 'python') {
    $script = cli_env('TRYON_SCRIPT', $server . '/../tools/tryon3d/product3d.py');
    $cmd = array_merge([cli_env('TRYON_PYTHON', 'python3'), $script], $toolArgs($server));
} else {
    // the server folder is mounted at /srv inside the container
    $cmd = array_merge(
        ['docker', 'run', '--rm', '-v', $server . ':/srv', cli_env('TRYON_DOCKER_IMAGE', 'xcity-tryon')],
        $toolArgs('/srv')
    );
}

$line = implode(' ', array_map('escapeshellarg', $cmd));

if ($dryRun) {
    cli_log("next: product {$id} → {$relOut}");
    echo $line, PHP_EOL;
    exit(0);
}

cli_log("product {$id} ({$name}): building v{$version}");
$started = time();
$output = [];
exec($line . ' 2>&1', $output, $exit);
cli_log("product {$id}: exit {$exit} after " . (time() - $started) . 's');

$manifest = json_decode((string) @file_get_contents($absOut . '/manifest.json'), true);
$manifest = is_array($manifest) ? $manifest : [];

if ($exit === 0) {
    $glb = function (?string $file) use ($relOut, $absOut): ?string {
        return ($file && is_file($absOut . '/' . basename($file))) ? $relOut . '/' . basename($file) : null;
    };

    $m = $glb($manifest['tryon_glb_m'] ?? null);
    $f = $glb($manifest['tryon_glb_f'] ?? null);

    if ($m === null && $f === null) {
        $finish(['tryon_status' => 'failed', 'tryon_error' => 'Build finished but wrote no 3D file']);
        exit(1);
    }

    $fields = [
        'tryon_glb_m' => $m,
        'tryon_glb_f' => $f,
        'tryon_version' => $version,
        'tryon_status' => $autoApprove ? 'ready' : 'review',
        'tryon_error' => null,
    ];

    if ((int) $product['tryon_type_manual'] !== 1 && !empty($manifest['tryon_type'])) {
        $fields['tryon_type'] = $manifest['tryon_type'];
    }

    $finish($fields);
    cli_log("product {$id}: {$fields['tryon_status']} (v{$version})");
    exit(0);
}

if ($exit === 2) {
    if (($manifest['status'] ?? '') === 'needs_model') {
        $finish(['tryon_status' => 'failed', 'tryon_error' => 'Accessory needs a 3D model of the item first']);
    } else {
        $finish(['tryon_status' => 'no_type', 'tryon_error' => null]);
    }

    exit(0);
}

// failed: keep the last lines of the log for the vendor screen
$log = @file($absOut . '/log.txt', FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: $output;
$tail = trim(implode(' | ', array_slice($log, -3)));
$tail = str_replace($server, '', $tail);

$finish([
    'tryon_status' => 'failed',
    'tryon_error' => mb_substr('Build failed: ' . ($tail !== '' ? $tail : 'exit ' . $exit), 0, 255, 'UTF-8'),
]);
exit(1);
