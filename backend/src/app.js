const express = require('express');
const cors = require('cors');
const apiRoutes = require('./routes');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'arc3d-backend', storage: 'cloudflare-r2' });
});

app.use('/api', apiRoutes);

module.exports = app;