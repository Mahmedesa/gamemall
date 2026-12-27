<?php

namespace App\Services;

use App\Core\Database;

/**
 * Who runs a store: the vendor on the store row, or the vendor who rents it
 * now. A unit of the mall has nobody on its row; only the lease (an active
 * assignment) says who runs it.
 */
class StoreAccess
{
    /** Start of the vendor's running lease on this store, or null. */
    public static function leaseStart(int $storeId, int $vendorId): ?string
    {
        $stmt = Database::connection()->prepare(
            "SELECT MIN(start_date)
             FROM shop_store_vendor_assignments
             WHERE store_id = ?
               AND Vendors_com_id = ?
               AND assignment_status = 'ACTIVE'
               AND start_date <= NOW()
               AND (end_date IS NULL OR end_date >= NOW())"
        );
        $stmt->execute([$storeId, $vendorId]);

        return $stmt->fetchColumn() ?: null;
    }

    public static function owns(?array $store, int $vendorId): bool
    {
        return $store && $vendorId > 0 && (int) $store['Vendors_com_id'] === $vendorId;
    }

    public static function manages(?array $store, int $vendorId): bool
    {
        return self::owns($store, $vendorId)
            || ($store && self::leaseStart((int) $store['store_id'], $vendorId) !== null);
    }

    /**
     * A tenant gets the orders of the own lease only, not the customers of
     * whoever rented the unit before.
     */
    public static function managesOrder(?array $store, array $order, int $vendorId): bool
    {
        if (self::owns($store, $vendorId)) {
            return true;
        }

        $since = $store ? self::leaseStart((int) $store['store_id'], $vendorId) : null;

        return $since !== null && $order['created_at'] >= $since;
    }

    /** The vendor to tell about a new order: the tenant, else the owner; 0 = nobody. */
    public static function vendorFor(array $store): int
    {
        $stmt = Database::connection()->prepare(
            "SELECT Vendors_com_id
             FROM shop_store_vendor_assignments
             WHERE store_id = ?
               AND assignment_status = 'ACTIVE'
               AND start_date <= NOW()
               AND (end_date IS NULL OR end_date >= NOW())
             ORDER BY assignment_id DESC
             LIMIT 1"
        );
        $stmt->execute([(int) $store['store_id']]);

        return (int) ($stmt->fetchColumn() ?: ($store['Vendors_com_id'] ?? 0));
    }
}
