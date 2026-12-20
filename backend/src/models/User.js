const db = require('../config/db');

class UserModel {
  static async create({ full_name, email, password, role = 'client' }) {
    const [result] = await db.execute(
      'INSERT INTO `user` (full_name, email, password, role) VALUES (?, ?, ?, ?)',
      [full_name, email.toLowerCase(), password, role]
    );
    return this.findById(result.insertId);
  }

  static async findByEmail(email) {
    const [rows] = await db.execute(
      'SELECT user_id, full_name, email, password, role, created_at FROM `user` WHERE email = ?',
      [email.toLowerCase()]
    );
    return rows[0] || null;
  }

  static async findById(user_id) {
    const [rows] = await db.execute(
      'SELECT user_id, full_name, email, role, created_at FROM `user` WHERE user_id = ?',
      [Number(user_id)]
    );
    return rows[0] || null;
  }

  static async listAll() {
    const [rows] = await db.execute(
      'SELECT user_id, full_name, email, role, created_at FROM `user` ORDER BY user_id DESC'
    );
    return rows;
  }
}

module.exports = UserModel;