<?php
// 격리된 Docker 시험 계정. 운영 자격 증명으로 사용하지 않는다.
$CONFIG = [
    'objectstore' => [
        'class' => 'OC\\Files\\ObjectStore\\S3',
        'arguments' => [
            'bucket' => 'nextcloud', 'autocreate' => false,
            'key' => getenv('P6_S3_KEY') ?: 'S3RVER', 'secret' => getenv('P6_S3_SECRET') ?: 'S3RVER',
            'hostname' => getenv('P6_S3_HOST') ?: 's3', 'port' => 9000, 'use_ssl' => false,
            'region' => 'us-east-1', 'use_path_style' => true,
        ],
    ],
    'trusted_proxies' => [getenv('P6_PUBLIC_HOST') ?: 'proxy'],
    'overwriteprotocol' => 'https',
    'overwritehost' => getenv('P6_PUBLIC_HOST') ?: 'proxy',
    'overwritewebroot' => '/nextcloud',
];
