const db = require('../config/db');

class ProjectRevisionModel {
  static async create({ prorev_description, pro_id, user_id, dev_id }) {
    const [result] = await db.execute(
      'INSERT INTO project_revisions (prorev_description, pro_id, user_id, dev_id) VALUES (?, ?, ?, ?)',
      [prorev_description, Number(pro_id), Number(user_id), Number(dev_id)]
    );
    return this.findById(result.insertId);
  }

  static async findById(prorev_id) {
    const [rows] = await db.execute(
      `SELECT prorev_id, prorev_description, pro_id, user_id, dev_id
       FROM project_revisions
       WHERE prorev_id = ?`,
      [Number(prorev_id)]
    );
    return rows[0] || null;
  }

  static async listByProject(pro_id) {
    const [rows] = await db.execute(
      `SELECT prorev_id, prorev_description, pro_id, user_id, dev_id
       FROM project_revisions
       WHERE pro_id = ?
       ORDER BY prorev_id DESC`,
      [Number(pro_id)]
    );
    return rows;
  }
}

module.exports = ProjectRevisionModel;