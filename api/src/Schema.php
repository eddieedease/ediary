<?php
declare(strict_types=1);

namespace Ediary;

/**
 * Creates tables and default data. Used by the web installer and the Docker dev setup.
 */
final class Schema
{
    /** Bump when the database needs changes that CREATE TABLE IF NOT EXISTS can't make on its own. */
    public const REVISION = 2;

    public static function install(): void
    {
        $sql = file_get_contents(EDIARY_ROOT . '/database/schema.sql');
        // Strip comments, split on statement terminators.
        $sql = preg_replace('/^\s*--.*$/m', '', $sql);
        foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) {
            Database::pdo()->exec($statement);
        }
        self::migrate();
        self::seedItemTypes();
        self::setSetting('schema_version', EDIARY_VERSION);
        self::setSetting('schema_revision', (string) self::REVISION);
    }

    /**
     * Brings an existing installation up to date (new tables/columns) after files were
     * uploaded. Costs one small query per request when nothing needs to be done.
     */
    public static function upgradeIfNeeded(): void
    {
        $current = (int) (Database::value('SELECT value FROM settings WHERE name = "schema_revision"') ?: 1);
        if ($current < self::REVISION && self::isInstalled()) {
            self::install();
        }
    }

    /** Column changes for databases created by an older version. Every step is idempotent. */
    private static function migrate(): void
    {
        // r2: email verification for self-registered accounts. Existing users count as verified.
        if (!Database::one("SHOW COLUMNS FROM users LIKE 'is_verified'")) {
            Database::pdo()->exec('ALTER TABLE users ADD COLUMN is_verified TINYINT(1) NOT NULL DEFAULT 1 AFTER is_active');
        }
    }

    public static function isInstalled(): bool
    {
        try {
            return (int) Database::value('SELECT COUNT(*) FROM users WHERE role = "admin"') > 0;
        } catch (\Throwable) {
            return false;
        }
    }

    /** The five defaults. Existing rows are left untouched so admin edits survive re-runs. */
    public static function defaultItemTypes(): array
    {
        return [
            [
                'slug' => 'day_score', 'label_nl' => 'Dagscore', 'label_en' => 'Day score',
                'description_nl' => 'Hoe was je dag, alles bij elkaar?', 'description_en' => 'How was your day, all things considered?',
                'kind' => 'scale', 'min_value' => 1, 'max_value' => 10, 'step' => 1,
                'low_label_nl' => 'Slecht', 'low_label_en' => 'Bad', 'high_label_nl' => 'Top', 'high_label_en' => 'Great',
                'icon' => 'sun', 'color' => '#f59e0b', 'invert' => 0,
            ],
            [
                'slug' => 'energy', 'label_nl' => 'Energie', 'label_en' => 'Energy',
                'description_nl' => 'Hoeveel energie had je?', 'description_en' => 'How much energy did you have?',
                'kind' => 'scale', 'min_value' => 1, 'max_value' => 10, 'step' => 1,
                'low_label_nl' => 'Leeg', 'low_label_en' => 'Drained', 'high_label_nl' => 'Vol', 'high_label_en' => 'Charged',
                'icon' => 'bolt', 'color' => '#10b981', 'invert' => 0,
            ],
            [
                'slug' => 'sleep', 'label_nl' => 'Slaap', 'label_en' => 'Sleep',
                'description_nl' => 'Hoe goed heb je geslapen?', 'description_en' => 'How well did you sleep?',
                'kind' => 'scale', 'min_value' => 1, 'max_value' => 10, 'step' => 1,
                'low_label_nl' => 'Onrustig', 'low_label_en' => 'Restless', 'high_label_nl' => 'Uitgerust', 'high_label_en' => 'Rested',
                'icon' => 'moon', 'color' => '#6366f1', 'invert' => 0,
            ],
            [
                'slug' => 'emotion', 'label_nl' => 'Emotie', 'label_en' => 'Emotion',
                'description_nl' => 'Voelde je je laag of hoog?', 'description_en' => 'Did you feel low or high?',
                'kind' => 'polarity', 'min_value' => -5, 'max_value' => 5, 'step' => 1,
                'low_label_nl' => 'Laag', 'low_label_en' => 'Low', 'high_label_nl' => 'Hoog', 'high_label_en' => 'High',
                'icon' => 'heart', 'color' => '#ec4899', 'invert' => 0,
            ],
            [
                'slug' => 'stress', 'label_nl' => 'Stress', 'label_en' => 'Stress',
                'description_nl' => 'Hoeveel spanning ervoer je?', 'description_en' => 'How much tension did you feel?',
                'kind' => 'scale', 'min_value' => 1, 'max_value' => 10, 'step' => 1,
                'low_label_nl' => 'Ontspannen', 'low_label_en' => 'Relaxed', 'high_label_nl' => 'Gespannen', 'high_label_en' => 'Tense',
                'icon' => 'flame', 'color' => '#ef4444', 'invert' => 1,
            ],
        ];
    }

    private static function seedItemTypes(): void
    {
        foreach (self::defaultItemTypes() as $i => $type) {
            $exists = Database::value('SELECT id FROM item_types WHERE slug = ?', [$type['slug']]);
            if ($exists) {
                continue;
            }
            Database::insert('item_types', $type + ['is_system' => 1, 'sort_order' => ($i + 1) * 10]);
        }
    }

    public static function createUser(string $username, string $password, string $role, string $displayName = '', string $locale = 'nl', ?string $email = null): int
    {
        return Database::insert('users', [
            'username'      => $username,
            'password_hash' => Auth::hash($password),
            'role'          => $role,
            'display_name'  => $displayName,
            'locale'        => $locale,
            'email'         => $email,
        ]);
    }

    public static function setSetting(string $name, string $value): void
    {
        Database::run(
            'INSERT INTO settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
            [$name, $value]
        );
    }
}
