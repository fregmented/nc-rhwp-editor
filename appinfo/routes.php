<?php

declare(strict_types=1);

return ['routes' => [
    ['name' => 'editor#index', 'url' => '/editor/{fileId}', 'verb' => 'GET', 'requirements' => ['fileId' => '\\d+']],
    ['name' => 'file#meta', 'url' => '/api/files/{fileId}/meta', 'verb' => 'GET', 'requirements' => ['fileId' => '\\d+']],
    ['name' => 'file#content', 'url' => '/api/files/{fileId}/content', 'verb' => 'GET', 'requirements' => ['fileId' => '\\d+']],
    ['name' => 'file#update', 'url' => '/api/files/{fileId}/content', 'verb' => 'PUT', 'requirements' => ['fileId' => '\\d+']],
    ['name' => 'file#copy', 'url' => '/api/files/{fileId}/copy', 'verb' => 'PUT', 'requirements' => ['fileId' => '\\d+']],
    ['name' => 'file#browse', 'url' => '/api/folders', 'verb' => 'GET'],
    ['name' => 'file#target', 'url' => '/api/files/{fileId}/target', 'verb' => 'GET', 'requirements' => ['fileId' => '\\d+']],
    ['name' => 'studio#index', 'url' => '/studio', 'verb' => 'GET'],
    ['name' => 'studio#poc', 'url' => '/poc', 'verb' => 'GET'],
    ['name' => 'studio#printSurface', 'url' => '/print', 'verb' => 'GET'],
]];
