-- ediary database schema (MySQL 5.7+/8, MariaDB 10.3+)
-- All statements are idempotent so the installer and dev setup can re-run them.

CREATE TABLE IF NOT EXISTS users (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username       VARCHAR(50)  NOT NULL,
  email          VARCHAR(190) NULL,
  display_name   VARCHAR(100) NOT NULL DEFAULT '',
  password_hash  VARCHAR(255) NOT NULL,
  role           ENUM('admin','user') NOT NULL DEFAULT 'user',
  locale         CHAR(2) NOT NULL DEFAULT 'nl',
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  is_verified    TINYINT(1) NOT NULL DEFAULT 1, -- 0 = self-registered, email not confirmed yet
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at  DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_tokens (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NOT NULL,
  token_hash    CHAR(64) NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at  DATETIME NULL,
  expires_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tokens_hash (token_hash),
  KEY idx_tokens_user (user_id),
  CONSTRAINT fk_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_attempts (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ip           VARCHAR(45) NOT NULL,
  username     VARCHAR(50) NOT NULL,
  attempted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_attempts_lookup (ip, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Single-use tokens sent by email (only the SHA-256 hash is stored).
CREATE TABLE IF NOT EXISTS user_tokens (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  purpose     VARCHAR(20) NOT NULL,
  token_hash  CHAR(64) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at  DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_tokens_hash (token_hash),
  KEY idx_user_tokens_user (user_id, purpose),
  CONSTRAINT fk_user_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Generic per-IP rate limiting for public endpoints (registration, resend, verify).
CREATE TABLE IF NOT EXISTS rate_limits (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ip          VARCHAR(45) NOT NULL,
  action      VARCHAR(30) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_rate_lookup (action, ip, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- System-wide definitions of what can be logged per day.
-- kind: scale (e.g. 1-10), polarity (e.g. -5 low .. +5 high), boolean (yes/no), number (free number + unit)
CREATE TABLE IF NOT EXISTS item_types (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug            VARCHAR(60) NOT NULL,
  label_nl        VARCHAR(100) NOT NULL,
  label_en        VARCHAR(100) NOT NULL,
  description_nl  VARCHAR(255) NOT NULL DEFAULT '',
  description_en  VARCHAR(255) NOT NULL DEFAULT '',
  kind            ENUM('scale','polarity','boolean','number') NOT NULL DEFAULT 'scale',
  min_value       DECIMAL(10,2) NOT NULL DEFAULT 1,
  max_value       DECIMAL(10,2) NOT NULL DEFAULT 10,
  step            DECIMAL(10,2) NOT NULL DEFAULT 1,
  unit            VARCHAR(20) NOT NULL DEFAULT '',
  low_label_nl    VARCHAR(50) NOT NULL DEFAULT '',
  low_label_en    VARCHAR(50) NOT NULL DEFAULT '',
  high_label_nl   VARCHAR(50) NOT NULL DEFAULT '',
  high_label_en   VARCHAR(50) NOT NULL DEFAULT '',
  icon            VARCHAR(40) NOT NULL DEFAULT 'circle',
  color           VARCHAR(7)  NOT NULL DEFAULT '#6366f1',
  invert          TINYINT(1) NOT NULL DEFAULT 0, -- 1 = higher value is "worse" (e.g. stress)
  is_system       TINYINT(1) NOT NULL DEFAULT 0,
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  sort_order      INT NOT NULL DEFAULT 0,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_item_types_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One diary entry per user per day.
CREATE TABLE IF NOT EXISTS entries (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  entry_date  DATE NOT NULL,
  body        MEDIUMTEXT NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_entries_user_date (user_id, entry_date),
  CONSTRAINT fk_entries_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS entry_values (
  entry_id      INT UNSIGNED NOT NULL,
  item_type_id  INT UNSIGNED NOT NULL,
  value         DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (entry_id, item_type_id),
  KEY idx_values_type (item_type_id),
  CONSTRAINT fk_values_entry FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE,
  CONSTRAINT fk_values_type  FOREIGN KEY (item_type_id) REFERENCES item_types (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS entry_images (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  entry_id       INT UNSIGNED NOT NULL,
  user_id        INT UNSIGNED NOT NULL,
  filename       VARCHAR(80)  NOT NULL,
  original_name  VARCHAR(255) NOT NULL DEFAULT '',
  mime           VARCHAR(40)  NOT NULL,
  width          INT UNSIGNED NOT NULL DEFAULT 0,
  height         INT UNSIGNED NOT NULL DEFAULT 0,
  size_bytes     INT UNSIGNED NOT NULL DEFAULT 0,
  caption        VARCHAR(255) NOT NULL DEFAULT '',
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_images_entry (entry_id),
  CONSTRAINT fk_images_entry FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE,
  CONSTRAINT fk_images_user  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  name   VARCHAR(60) NOT NULL,
  value  TEXT NOT NULL,
  PRIMARY KEY (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
