CREATE TABLE IF NOT EXISTS `#__arabyhosttextrepair_changes` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `batch` char(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `changed` datetime NOT NULL,
  `user_id` int unsigned NOT NULL DEFAULT 0,
  `table_name` varchar(64) NOT NULL,
  `row_key` varchar(500) NOT NULL,
  `field_name` varchar(64) NOT NULL,
  `was` longtext NOT NULL,
  `now_hash` char(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `undone` tinyint unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_batch` (`batch`, `undone`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 DEFAULT COLLATE=utf8mb4_unicode_ci;
