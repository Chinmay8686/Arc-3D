-- Arc3D ERP MySQL Schema (MySQL Workbench)
CREATE DATABASE IF NOT EXISTS arc3d_erp
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE arc3d_erp;

-- 1. USER
CREATE TABLE IF NOT EXISTS user (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  password VARCHAR(300) NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'client',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. DEVELOPER
CREATE TABLE IF NOT EXISTS developer (
  dev_id INT AUTO_INCREMENT PRIMARY KEY,
  dev_info VARCHAR(150),
  user_id INT NOT NULL,
  CONSTRAINT fk_developer_user
    FOREIGN KEY (user_id) REFERENCES `user` (user_id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 3. PACKAGE
CREATE TABLE IF NOT EXISTS package (
  pack_id INT AUTO_INCREMENT PRIMARY KEY,
  pack_name VARCHAR(100) NOT NULL,
  pack_price DECIMAL(10,2) NOT NULL,
  pack_duration VARCHAR(50) NOT NULL
) ENGINE=InnoDB;

-- 4. PROJECT
CREATE TABLE IF NOT EXISTS project (
  pro_id INT AUTO_INCREMENT PRIMARY KEY,
  pro_info VARCHAR(150),
  pack_id INT NOT NULL,
  dev_id INT NOT NULL,
  user_id INT NOT NULL,
  CONSTRAINT fk_project_package
    FOREIGN KEY (pack_id) REFERENCES package (pack_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_project_developer
    FOREIGN KEY (dev_id) REFERENCES developer (dev_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_project_user
    FOREIGN KEY (user_id) REFERENCES `user` (user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 5. PAYMENT
CREATE TABLE IF NOT EXISTS payment (
  pay_id INT AUTO_INCREMENT PRIMARY KEY,
  pay_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  pay_amt DECIMAL(10,2) NOT NULL,
  pay_status VARCHAR(30) NOT NULL DEFAULT 'Pending',
  user_id INT NOT NULL,
  CONSTRAINT fk_payment_user
    FOREIGN KEY (user_id) REFERENCES `user` (user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 6. PROJECT REVISIONS
CREATE TABLE IF NOT EXISTS project_revisions (
  prorev_id INT AUTO_INCREMENT PRIMARY KEY,
  prorev_description VARCHAR(150) NOT NULL,
  pro_id INT NOT NULL,
  user_id INT NOT NULL,
  dev_id INT NOT NULL,
  CONSTRAINT fk_revision_project
    FOREIGN KEY (pro_id) REFERENCES project (pro_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_revision_user
    FOREIGN KEY (user_id) REFERENCES `user` (user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_revision_developer
    FOREIGN KEY (dev_id) REFERENCES developer (dev_id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- Optional starter packages
INSERT INTO package (pack_name, pack_price, pack_duration) VALUES
  ('Standard', 1500.00, '7 days'),
  ('Extended', 2800.00, '14 days'),
  ('Urgent Express', 3000.00, '3 days');