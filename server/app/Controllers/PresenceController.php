<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Response;
use App\Services\PresenceService;
use Throwable;

class PresenceController
{
    /** POST /api/mall/presence  {scene, x, y, z, rot_y, state, client, device, input} or {leave: true, device} */
    public function update(): void
    {
        try {
            $body = json_decode((string) file_get_contents('php://input'), true);
            Response::success(
                (new PresenceService())->update(Auth::user(), is_array($body) ? $body : []),
                'Players nearby'
            );
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }

    /** GET /api/mall/position  where this customer stood last (or stands now on another device) */
    public function position(): void
    {
        try {
            Response::success((new PresenceService())->position(Auth::user()), 'Position');
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }

    /** GET /api/mall/presence/avatars?ids=1,2,3 */
    public function avatars(): void
    {
        try {
            $byId = (new PresenceService())->avatars(Auth::user(), (string) ($_GET['ids'] ?? ''));

            // ?list=1 → [{id, profile}] for clients without dictionary JSON (Unity JsonUtility)
            if (!empty($_GET['list'])) {
                $list = [];
                foreach ($byId as $id => $profile) {
                    $list[] = ['id' => (int) $id, 'profile' => $profile];
                }
                Response::success($list, 'Avatars');
            }

            Response::success($byId, 'Avatars');
        } catch (Throwable $e) {
            $this->fail($e);
        }
    }

    private function fail(Throwable $e): void
    {
        $code = (int) $e->getCode();
        if (!in_array($code, [401, 403, 422, 503], true)) {
            error_log('[presence] ' . $e->getMessage());
            $code = $e instanceof \PDOException ? 500 : 400;
        }
        Response::error($code === 500 ? 'Server error' : $e->getMessage(), $code);
    }
}
