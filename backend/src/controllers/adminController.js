const UserModel = require('../models/User');
const ProjectModel = require('../models/Project');
const PaymentModel = require('../models/Payment');

class AdminController {
  async listUsers(req, res) {
    try {
      const users = await UserModel.listAll();
      return res.json({ users });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }

  async reports(req, res) {
    try {
      const [users, projects, payments] = await Promise.all([
        UserModel.listAll(),
        ProjectModel.listForUser({ role: 'admin' }),
        PaymentModel.listForUser({ role: 'admin' }),
      ]);

      const totalRevenue = payments
        .filter((p) => ['Paid', 'Settled'].includes(p.pay_status))
        .reduce((sum, p) => sum + Number(p.pay_amt), 0);

      return res.json({
        totalUsers: users.length,
        totalProjects: projects.length,
        totalPayments: payments.length,
        totalRevenue,
      });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }
}

module.exports = new AdminController();