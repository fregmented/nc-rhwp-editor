<?php
declare(strict_types=1);

namespace OCA\Rhwp\Service;

use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUserSession;

final class FolderService {
    public function __construct(private IUserSession $session, private IRootFolder $root) {}

    private function userRoot(): Folder {
        $user = $this->session->getUser();
        if ($user === null) { throw new ApiException(401, 'unauthenticated', '다시 로그인해 주세요.'); }
        return $this->root->getUserFolder($user->getUID());
    }

    public function folder(int $id): Folder {
        $root = $this->userRoot();
        if (($id === 0 || $id === $root->getId()) && $root->isReadable()) { return $root; }
        $candidates = [];
        foreach ($id > 0 ? $root->getById($id) : [] as $node) {
            if ($node instanceof Folder && $node->isReadable() && str_starts_with($node->getPath(), $root->getPath() . '/')) {
                $candidates[$node->getPath()] = $node;
            }
        }
        if (count($candidates) !== 1) { throw new ApiException(404, 'folder_not_found', '접근 가능한 폴더를 찾을 수 없습니다.'); }
        return array_values($candidates)[0];
    }

    public function listing(int $id, string $search = '', int $offset = 0): array {
        if ($offset < 0 || mb_strlen($search) > 200) { throw new ApiException(422, 'invalid_folder_query', '폴더 검색 조건을 확인하세요.'); }
        $root = $this->userRoot();
        $folder = $this->folder($id);
        $entries = [];
        foreach ($folder->getDirectoryListing() as $node) {
            if (!$node->isReadable() || !str_starts_with($node->getPath(), $root->getPath() . '/')) { continue; }
            if ($search !== '' && mb_stripos($node->getName(), $search) === false) { continue; }
            if (!$node instanceof Folder && !$node instanceof File) { continue; }
            $entries[] = ['id' => $node->getId(), 'name' => $node->getName(), 'type' => $node instanceof Folder ? 'folder' : 'file', 'canUpdate' => $node instanceof File && $node->isUpdateable()];
        }
        usort($entries, static fn(array $a, array $b): int => ($a['type'] !== $b['type'] ? ($a['type'] === 'folder' ? -1 : 1) : strnatcasecmp($a['name'], $b['name'])));
        $isRoot = $folder->getId() === $root->getId();
        return ['id' => $folder->getId(), 'path' => $isRoot ? '/' : substr($folder->getPath(), strlen($root->getPath())),
            'parentId' => $isRoot ? null : $folder->getParent()->getId(), 'canCreate' => $folder->isCreatable(),
            'entries' => array_slice($entries, $offset, 100), 'total' => count($entries), 'offset' => $offset];
    }
}
