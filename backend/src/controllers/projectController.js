const ProjectModel = require('../models/Project');
const PackageModel = require('../models/Package');
const DeveloperModel = require('../models/Developer');
const PaymentModel = require('../models/Payment');
const ProjectRevisionModel = require('../models/ProjectRevision');
const storageService = require('../services/storageService');

class ProjectController {
  async listPackages(req, res) {
    try {
      const packages = await PackageModel.listAll();
      return res.json({ packages });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }

  async createPackage(req, res) {
    try {
      const { pack_name, pack_price, pack_duration } = req.body;
      if (!pack_name || pack_price === undefined || !pack_duration) {
        return res.status(400).json({ message: 'pack_name, pack_price, and pack_duration are required' });
      }
      const pkg = await PackageModel.create({ pack_name, pack_price, pack_duration });
      return res.status(201).json({ package: pkg });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }

  async listDevelopers(req, res) {
    try {
      const developers = await DeveloperModel.listAll();
      return res.json({ developers });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }

  async createProject(req, res) {
    try {
      const { pro_info, pack_id, dev_id } = req.body;
      if (!pack_id || !dev_id) {
        return res.status(400).json({ message: 'pack_id and dev_id are required' });
      }

      const pkg = await PackageModel.findById(pack_id);
      if (!pkg) return res.status(404).json({ message: 'Package not found' });

      const dev = await DeveloperModel.findById(dev_id);
      if (!dev) return res.status(404).json({ message: 'Developer not found' });

      let uploadedFile = null;
      if (req.file) {
        uploadedFile = await storageService.uploadProjectFile(req.file, `clients/${req.user.user_id}/refs`);
      }

      const payloadInfo = uploadedFile
        ? JSON.stringify({
            description: pro_info || '',
            referenceFile: uploadedFile,
          })
        : pro_info || '';

      const project = await ProjectModel.create({
        pro_info: payloadInfo,
        pack_id,
        dev_id,
        user_id: req.user.user_id,
      });

      return res.status(201).json({ project, uploadedFile });
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }
  }

  async listProjects(req, res) {
    try {
      const projects = await ProjectModel.listForUser(req.user);
      return res.json({ projects });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }

  async uploadDeliverable(req, res) {
    try {
      const project = await ProjectModel.findById(req.params.id);
      if (!project) return res.status(404).json({ message: 'Project not found' });

      const uploadedFile = await storageService.uploadProjectFile(
        req.file,
        `projects/${project.pro_id}/deliverables`
      );

      return res.status(201).json({
        pro_id: project.pro_id,
        deliverable: uploadedFile,
      });
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }
  }

  async createRevision(req, res) {
    try {
      const project = await ProjectModel.findById(req.params.id);
      if (!project) return res.status(404).json({ message: 'Project not found' });

      const { prorev_description } = req.body;
      if (!prorev_description) {
        return res.status(400).json({ message: 'prorev_description is required' });
      }

      const revision = await ProjectRevisionModel.create({
        prorev_description,
        pro_id: project.pro_id,
        user_id: req.user.user_id,
        dev_id: project.dev_id,
      });

      return res.status(201).json({ revision });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }

  async listRevisions(req, res) {
    try {
      const revisions = await ProjectRevisionModel.listByProject(req.params.id);
      return res.json({ revisions });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }

  async createPayment(req, res) {
    try {
      const { pay_amt, pay_status } = req.body;
      if (pay_amt === undefined) {
        return res.status(400).json({ message: 'pay_amt is required' });
      }

      const payment = await PaymentModel.create({
        pay_amt,
        pay_status: pay_status || 'Paid',
        user_id: req.user.user_id,
      });

      return res.status(201).json({ payment });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }

  async listPayments(req, res) {
    try {
      const payments = await PaymentModel.listForUser(req.user);
      return res.json({ payments });
    } catch (err) {
      return res.status(500).json({ message: err.message });
    }
  }
}

module.exports = new ProjectController();