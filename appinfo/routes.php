<?php

declare(strict_types=1);

return ['routes' => [
    ['name' => 'file#meta', 'url' => '/api/files/{fileId}/meta', 'verb' => 'GET', 'requirements' => ['fileId' => '\\d+']],
    ['name' => 'file#content', 'url' => '/api/files/{fileId}/content', 'verb' => 'GET', 'requirements' => ['fileId' => '\\d+']],
    ['name' => 'file#update', 'url' => '/api/files/{fileId}/content', 'verb' => 'PUT', 'requirements' => ['fileId' => '\\d+']],
    ['name' => 'studio#index', 'url' => '/studio', 'verb' => 'GET'],
    ['name' => 'studio#poc', 'url' => '/poc', 'verb' => 'GET'],
]];
