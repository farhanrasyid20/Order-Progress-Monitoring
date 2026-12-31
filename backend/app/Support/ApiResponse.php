<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;

final class ApiResponse
{
    public static function success(array $data, int $status = 200): JsonResponse
    {
        return response()->json(['data' => $data], $status);
    }

    public static function error(string $code, string $message, int $status, ?array $details = null): JsonResponse
    {
        $body = ['error' => ['code' => $code, 'message' => $message]];

        if ($details !== null) {
            $body['error']['details'] = $details;
        }

        return response()->json($body, $status);
    }
}
