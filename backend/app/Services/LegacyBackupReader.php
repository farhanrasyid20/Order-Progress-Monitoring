<?php
namespace App\Services;

final class LegacyBackupReader {
    public function read(string $path): array {
        if (! is_file($path) || ! is_readable($path)) throw new \RuntimeException('Backup file is not readable.');
        $size = filesize($path);
        if ($size === false || $size > 536870912) throw new \RuntimeException('Backup exceeds the 512 MB import safety limit.');
        $raw = file_get_contents($path);
        if ($raw === false) throw new \RuntimeException('Backup could not be read.');
        $backup = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($backup) || ($backup['format'] ?? null) !== 'cots-legacy-backup-v1' ||
            ! is_string($backup['origin'] ?? null) || ! preg_match('~^https?://[^/]+$~', $backup['origin']) ||
            ! is_array($backup['localStorage'] ?? null) || ! is_array($backup['indexedDb']['batches'] ?? null))
            throw new \RuntimeException('Invalid COTS legacy backup envelope.');
        $parse = function (string $key) use ($backup): array {
            $value = $backup['localStorage'][$key] ?? null;
            if ($value === null) return [];
            if (! is_string($value)) throw new \RuntimeException("Invalid localStorage value for $key.");
            $parsed = json_decode($value, true, 512, JSON_THROW_ON_ERROR);
            if (! is_array($parsed) || ! array_is_list($parsed)) throw new \RuntimeException("Expected a list in $key.");
            return $parsed;
        };
        $batches = [];
        foreach ($backup['indexedDb']['batches'] as $entry) {
            if (! is_array($entry) || ! is_string($entry['key'] ?? null) || ! is_array($entry['value'] ?? null) ||
                isset($batches[$entry['key']])) throw new \RuntimeException('Invalid or duplicate FA IndexedDB batch key.');
            $batches[$entry['key']] = $entry['value'];
        }
        return [
            'sha256' => hash('sha256', $raw), 'origin' => $backup['origin'], 'capturedAt' => $backup['capturedAt'] ?? null,
            'orders' => $parse('cots-workflow-orders-v1'), 'manualTooling' => $parse('cots-offset-manual-tooling-v1'),
            'users' => $parse('cots-users-v1'), 'boardTypes' => $parse('cots-board-types-v1'),
            'faBatches' => $batches, 'sessionIssues' => is_array($backup['sessionIssues'] ?? null) ? $backup['sessionIssues'] : null,
            'sourcePresent' => array_combine(
                ['cots-workflow-orders-v1','cots-offset-manual-tooling-v1','cots-users-v1','cots-board-types-v1'],
                array_map(fn ($key) => is_string($backup['localStorage'][$key] ?? null),
                    ['cots-workflow-orders-v1','cots-offset-manual-tooling-v1','cots-users-v1','cots-board-types-v1'])),
            'preferenceKeys' => array_keys(array_filter($backup['localStorage'], fn ($value, $key) =>
                str_starts_with($key, 'cots:notification-read:') || $key === 'order-progress-monitoring:manfJoin1-options' || $key === 'cots:demo-session', ARRAY_FILTER_USE_BOTH)),
        ];
    }
}
