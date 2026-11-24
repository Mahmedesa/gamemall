<?php
namespace App\Controllers;

use App\Models\Governorate;
use App\Models\City;
use App\Core\Response;
use Throwable;

class LocationController
{
    private Governorate $governorate;
    private City $city;

    public function __construct()
    {
        $this->governorate = new Governorate();
        $this->city = new City();
    }

    /**
     * GET /api/governorates
     */
    public function governorates(): void
    {
        try {
            $governorates = $this->governorate->all();

            Response::success(
                $governorates,
                'Governorates fetched successfully'
            );

        } catch (Throwable $e) {
            Response::error($e->getMessage(), 500);
        }
    }

    /**
     * GET /api/cities?gov_id=1
     */
    public function cities(): void
    {
        try {
            $govId = $_GET['gov_id'] ?? null;

            if (
                $govId === null ||
                filter_var($govId, FILTER_VALIDATE_INT) === false ||
                (int) $govId <= 0
            ) {
                Response::error(
                    'A valid gov_id is required',
                    422
                );
                return;
            }

            $cities = $this->city
                ->where('gov_id', '=', (int) $govId)
                ->get();

            Response::success(
                $cities,
                'Cities fetched successfully'
            );

        } catch (Throwable $e) {
            Response::error($e->getMessage(), 500);
        }
    }
}
