const db = require('../config/db');

class PackageModel {
  static async listAll() {
    const [rows] = await db.execute(
      'SELECT pack_id, pack_name, pack_price, pack_duration FROM package ORDER BY pack_id ASC'
    );
    return rows;
  }

  static async findById(pack_id) {
    const [rows] = await db.execute(
      'SELECT pack_id, pack_name, pack_price, pack_duration FROM package WHERE pack_id = ?',
      [Number(pack_id)]
    );
    return rows[0] || null;
  }

  static async create({ pack_name, pack_price, pack_duration }) {
    const [result] = await db.execute(
      'INSERT INTO package (pack_name, pack_price, pack_duration) VALUES (?, ?, ?)',
      [pack_name, Number(pack_price), pack_duration]
    );
    return this.findById(result.insertId);
  }
}

module.exports = PackageModel;