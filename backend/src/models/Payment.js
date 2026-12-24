const db = require('../config/db');

class PaymentModel {
  static async create({ pay_amt, pay_status = 'Paid', user_id }) {
    const [result] = await db.execute(
      'INSERT INTO payment (pay_amt, pay_status, user_id) VALUES (?, ?, ?)',
      [Number(pay_amt), pay_status, Number(user_id)]
    );
    return this.findById(result.insertId);
  }

  static async findById(pay_id) {
    const [rows] = await db.execute(
      'SELECT pay_id, pay_date, pay_amt, pay_status, user_id FROM payment WHERE pay_id = ?',
      [Number(pay_id)]
    );
    return rows[0] || null;
  }

  static async listForUser(user) {
    if (user.role === 'admin') {
      const [rows] = await db.execute(
        'SELECT pay_id, pay_date, pay_amt, pay_status, user_id FROM payment ORDER BY pay_id DESC'
      );
      return rows;
    }
    const [rows] = await db.execute(
      'SELECT pay_id, pay_date, pay_amt, pay_status, user_id FROM payment WHERE user_id = ? ORDER BY pay_id DESC',
      [Number(user.user_id)]
    );
    return rows;
  }
}

module.exports = PaymentModel;