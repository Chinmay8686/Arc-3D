const db = require('../config/db');

class DeveloperModel {
  static async create({ dev_info, user_id }) {
    const [result] = await db.execute(
      'INSERT INTO developer (dev_info, user_id) VALUES (?, ?)',
      [dev_info || '', Number(user_id)]
    );
    return this.findById(result.insertId);
  }

  static async findById(dev_id) {
    const [rows] = await db.execute(
      `SELECT d.dev_id, d.dev_info, d.user_id, u.full_name, u.email
       FROM developer d
       JOIN \`user\` u ON u.user_id = d.user_id
       WHERE d.dev_id = ?`,
      [Number(dev_id)]
    );
    return rows[0] || null;
  }

  static async findByUserId(user_id) {
    const [rows] = await db.execute(
      'SELECT dev_id, dev_info, user_id FROM developer WHERE user_id = ?',
      [Number(user_id)]
    );
    return rows[0] || null;
  }

  static async listAll() {
    const [rows] = await db.execute(
      `SELECT d.dev_id, d.dev_info, d.user_id, u.full_name, u.email
       FROM developer d
       JOIN \`user\` u ON u.user_id = d.user_id
       ORDER BY d.dev_id DESC`
    );
    return rows;
  }
}

module.exports = DeveloperModel;