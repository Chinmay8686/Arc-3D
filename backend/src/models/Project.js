const db = require('../config/db');

class ProjectModel {
  static async create({ pro_info, pack_id, dev_id, user_id }) {
    const [result] = await db.execute(
      'INSERT INTO project (pro_info, pack_id, dev_id, user_id) VALUES (?, ?, ?, ?)',
      [pro_info, Number(pack_id), Number(dev_id), Number(user_id)]
    );
    return this.findById(result.insertId);
  }

  static async findById(pro_id) {
    const [rows] = await db.execute(
      `SELECT p.pro_id, p.pro_info, p.pack_id, p.dev_id, p.user_id,
              pk.pack_name, pk.pack_price, pk.pack_duration,
              u.full_name AS client_name,
              du.full_name AS developer_name
       FROM project p
       JOIN package pk ON pk.pack_id = p.pack_id
       JOIN \`user\` u ON u.user_id = p.user_id
       JOIN developer d ON d.dev_id = p.dev_id
       JOIN \`user\` du ON du.user_id = d.user_id
       WHERE p.pro_id = ?`,
      [Number(pro_id)]
    );
    return rows[0] || null;
  }

  static async listForUser(user) {
    if (user.role === 'admin') {
      const [rows] = await db.execute(
        `SELECT p.pro_id, p.pro_info, p.pack_id, p.dev_id, p.user_id,
                pk.pack_name, pk.pack_price, pk.pack_duration
         FROM project p
         JOIN package pk ON pk.pack_id = p.pack_id
         ORDER BY p.pro_id DESC`
      );
      return rows;
    }

    const [rows] = await db.execute(
      `SELECT p.pro_id, p.pro_info, p.pack_id, p.dev_id, p.user_id,
              pk.pack_name, pk.pack_price, pk.pack_duration
       FROM project p
       LEFT JOIN developer d ON d.dev_id = p.dev_id
       JOIN package pk ON pk.pack_id = p.pack_id
       WHERE p.user_id = ? OR d.user_id = ?
       ORDER BY p.pro_id DESC`,
      [Number(user.user_id), Number(user.user_id)]
    );
    return rows;
  }
}

module.exports = ProjectModel;