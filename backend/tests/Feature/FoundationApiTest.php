<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class FoundationApiTest extends TestCase
{
    public function test_versioned_health_endpoint_returns_standard_response(): void
    {
        $this->getJson('/api/v1/health')
            ->assertOk()
            ->assertExactJson(['data' => ['status' => 'ok']]);
    }

    public function test_api_errors_use_standard_sanitized_response(): void
    {
        $this->getJson('/api/v1/missing')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'not_found');

        Route::get('/api/v1/foundation-error-test', fn () => throw new \RuntimeException('internal secret'));

        $response = $this->getJson('/api/v1/foundation-error-test')
            ->assertStatus(500)
            ->assertJsonPath('error.code', 'server_error');

        $this->assertStringNotContainsString('internal secret', $response->getContent());
    }

    public function test_cors_allows_only_configured_frontend_origin_with_credentials(): void
    {
        $this->withHeaders([
            'Origin' => 'http://localhost:3000',
            'Access-Control-Request-Method' => 'GET',
        ])->options('/api/v1/health')
            ->assertNoContent()
            ->assertHeader('Access-Control-Allow-Origin', 'http://localhost:3000')
            ->assertHeader('Access-Control-Allow-Credentials', 'true');

        $untrustedResponse = $this->withHeaders([
            'Origin' => 'http://untrusted.example',
            'Access-Control-Request-Method' => 'GET',
        ])->options('/api/v1/health');

        $this->assertNotSame('http://untrusted.example', $untrustedResponse->headers->get('Access-Control-Allow-Origin'));
    }

    public function test_sanctum_csrf_cookie_endpoint_is_registered(): void
    {
        $this->get('/sanctum/csrf-cookie')->assertNoContent();
    }
}
