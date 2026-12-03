<?php

namespace App\Core;

use RuntimeException;

/**
 * Small schema checks so new features can ship before their migration runs
 * without breaking the endpoints that already exist.
 */
class Schema
{
    private static array $columns = [];
    private static array $tables = [];

    public static function hasTable(string $table): bool
    {
        if (!array_key_exists($table, self::$tables)) {
            $stmt = Database::connection()->prepare(
                'SELECT COUNT(*) FROM information_schema.TABLES ' .
                'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?'
            );
            $stmt->execute([$table]);
            self::$tables[$table] = (int) $stmt->fetchColumn() > 0;
        }

        return self::$tables[$table];
    }

    public static function hasColumn(string $table, string $column): bool
    {
        $key = $table . '.' . $column;

        if (!array_key_exists($key, self::$columns)) {
            $stmt = Database::connection()->prepare(
                'SELECT COUNT(*) FROM information_schema.COLUMNS ' .
                'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?'
            );
            $stmt->execute([$table, $column]);
            self::$columns[$key] = (int) $stmt->fetchColumn() > 0;
        }

        return self::$columns[$key];
    }

    /**
     * Throws a 503 naming the migration file when the column is missing.
     */
    public static function requireColumn(
        string $table,
        string $column,
        string $migration
    ): void {
        if (!self::hasColumn($table, $column)) {
            throw new RuntimeException(
                "Migration {$migration} has not been applied",
                503
            );
        }
    }

    public static function requireTable(string $table, string $migration): void
    {
        if (!self::hasTable($table)) {
            throw new RuntimeException(
                "Migration {$migration} has not been applied",
                503
            );
        }
    }
}
