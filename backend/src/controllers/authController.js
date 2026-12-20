const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const UserModel = require('../models/User');
const DeveloperModel = require('../models/Developer');

class AuthController {
  async register(req, res) {
    try {
      const { full_name, email, password, role, dev_info } = req.body;
      if (!full_name || !email || !password) {
        return res.status(400).json({ message: 'full_name, email, and password are required' });
      }

      const existing = await UserModel.findByEmail(email);
      if (existing) {
        return res.status(409).json({ message: 'Email already registered' });
      }

      const safeRole = ['client', 'developer', 'admin'].includes(role) ? role : 'client';
      const hashedPassword = await bcrypt.hash(password, 10);

      const user = await UserModel.create({
        full_name,
        email,
        password: hashedPassword,
        role: safeRole,
      });

      let developer = null;
      if (safeRole === 'developer') {
        developer = await DeveloperModel.create({
          dev_info: dev_info || '',
          user_id: user.user_id,
        });
      }

      return res.status(201).json({ user, developer });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }

  async login(req, res) {
    try {
      const { email, password } = req.body;
      const user = await UserModel.findByEmail(email || '');
      if (!user) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }

      const ok = await bcrypt.compare(password || '', user.password);
      if (!ok) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }

      const token = jwt.sign(
        { userId: user.user_id, role: user.role },
        env.jwtSecret,
        { expiresIn: '7d' }
      );

      const { password: _, ...safeUser } = user;
      return res.json({ token, user: safeUser });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }

  async me(req, res) {
    return res.json({ user: req.user });
  }
}

module.exports = new AuthController();