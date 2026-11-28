-- Field Employee Attendance & GPS Tracking Web System
-- Database Schema for MySQL / MariaDB (XAMPP / Production)

CREATE DATABASE IF NOT EXISTS `attendance_db` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `attendance_db`;

-- --------------------------------------------------------
-- Table structure for table `users`
-- --------------------------------------------------------
DROP TABLE IF EXISTS `attendance`;
DROP TABLE IF EXISTS `users`;

CREATE TABLE `users` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(150) NOT NULL UNIQUE,
  `password` VARCHAR(255) NOT NULL,
  `role` ENUM('admin', 'employee') NOT NULL DEFAULT 'employee',
  `phone` VARCHAR(20) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
-- Table structure for table `attendance`
-- --------------------------------------------------------
CREATE TABLE `attendance` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `punch_in_time` DATETIME NOT NULL,
  `punch_in_lat` DECIMAL(10, 8) NOT NULL,
  `punch_in_lng` DECIMAL(11, 8) NOT NULL,
  `punch_in_address` TEXT DEFAULT NULL,
  `punch_out_time` DATETIME DEFAULT NULL,
  `punch_out_lat` DECIMAL(10, 8) DEFAULT NULL,
  `punch_out_lng` DECIMAL(11, 8) DEFAULT NULL,
  `punch_out_address` TEXT DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `device_info` VARCHAR(255) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_user_id` (`user_id`),
  INDEX `idx_punch_in_time` (`punch_in_time`),
  INDEX `idx_user_punch` (`user_id`, `punch_in_time`),
  CONSTRAINT `fk_attendance_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
-- Seed Data: Default Accounts & Sample Attendance
-- Password for all accounts: Password123!
-- Bcrypt Hash ($2y$10$e0MYzXyjpJS7Pd0RVvHwHeFj98E2V8e7qTz5DqK2N5qK2N5qK2N5q or generated via password_hash)
-- --------------------------------------------------------

INSERT INTO `users` (`id`, `name`, `email`, `password`, `role`, `phone`, `created_at`) VALUES
(1, 'Admin Director', 'admin@fieldtrack.com', '$2y$10$w6z9V31Y8rUvE1rR6z8eCe7rK1.2hXv1qP/N3J9eI9Rk3M9xZ7N8i', 'admin', '+91 9876543210', NOW()),
(2, 'Rohan Kapoor (Field Support)', 'rohan@fieldtrack.com', '$2y$10$w6z9V31Y8rUvE1rR6z8eCe7rK1.2hXv1qP/N3J9eI9Rk3M9xZ7N8i', 'employee', '+91 9811122233', NOW()),
(3, 'Ananya Verma (Site Technician)', 'ananya@fieldtrack.com', '$2y$10$w6z9V31Y8rUvE1rR6z8eCe7rK1.2hXv1qP/N3J9eI9Rk3M9xZ7N8i', 'employee', '+91 9822233344', NOW()),
(4, 'Vikram Singh (Client Engineer)', 'vikram@fieldtrack.com', '$2y$10$w6z9V31Y8rUvE1rR6z8eCe7rK1.2hXv1qP/N3J9eI9Rk3M9xZ7N8i', 'employee', '+91 9833344455', NOW());

-- Sample attendance records for demo/testing
INSERT INTO `attendance` 
(`user_id`, `punch_in_time`, `punch_in_lat`, `punch_in_lng`, `punch_in_address`, `punch_out_time`, `punch_out_lat`, `punch_out_lng`, `punch_out_address`, `notes`, `device_info`, `created_at`) 
VALUES
(2, DATE_SUB(NOW(), INTERVAL 4 HOUR), 28.63150000, 77.21670000, 'Connaught Place, Inner Circle, New Delhi, Delhi 110001, India', NULL, NULL, NULL, NULL, 'Visiting Client Office for Router installation', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', NOW()),
(3, DATE_SUB(NOW(), INTERVAL 6 HOUR), 28.49500000, 77.08950000, 'DLF CyberHub, Phase 2, Sector 24, Gurugram, Haryana 122002, India', DATE_SUB(NOW(), INTERVAL 1 HOUR), 28.50200000, 77.09100000, 'DLF Phase 3 Metro Station, Gurugram, Haryana, India', 'Scheduled maintenance check completed at CyberHub tower B', 'Mozilla/5.0 (Linux; Android 14; SM-S928B)', DATE_SUB(NOW(), INTERVAL 1 DAY)),
(4, DATE_SUB(NOW(), INTERVAL 1 DAY), 28.62790000, 77.36490000, 'Sector 62, Electronic City, Noida, Uttar Pradesh 201309, India', DATE_SUB(NOW(), INTERVAL 18 HOUR), 28.62850000, 77.36550000, 'Block B, Industrial Area, Sector 62, Noida, Uttar Pradesh, India', 'Hardware replacement at client data hub', 'Mozilla/5.0 (Linux; Android 13; Pixel 7)', DATE_SUB(NOW(), INTERVAL 1 DAY));
