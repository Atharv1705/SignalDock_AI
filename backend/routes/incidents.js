const express = require('express');
const { getIncidents, saveFeedback, getCollectionStats } = require('../services/storageService');
const { recordFeedback, getMetrics } = require('../services/metricsService');
const { info, error: logError } = require('../utils/logger');

const router = express.Router();

/**
 * GET /api/incidents
 * Returns incidents with optional filtering and pagination
 */
router.get('/', (req, res, next) => {
  try {
    const { service, level, severity, search, page, limit } = req.query;
    let incidents = [...getIncidents()];

    if (service) {
      incidents = incidents.filter((incident) => incident.service === service);
    }

    if (level) {
      incidents = incidents.filter((incident) => incident.level === level);
    }

    if (severity) {
      incidents = incidents.filter((incident) => incident.severity === severity);
    }

    if (search) {
      const needle = search.toLowerCase();
      incidents = incidents.filter((incident) =>
        [
          incident.message,
          incident.root_cause,
          incident.solution,
          incident.service,
          incident.error_type,
          incident.alert?.type,
        ]
          .filter(Boolean)
          .some((value) => `${value}`.toLowerCase().includes(needle))
      );
    }

    // Sort newest first
    incidents.sort((a, b) => new Date(b.created_at || b.timestamp) - new Date(a.created_at || a.timestamp));

    // Pagination
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const total = incidents.length;
    const totalPages = Math.ceil(total / pageSize);
    const start = (pageNum - 1) * pageSize;
    const paginated = incidents.slice(start, start + pageSize);

    res.json({
      success: true,
      count: paginated.length,
      total,
      page: pageNum,
      totalPages,
      incidents: paginated,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/incidents/:id/feedback
 */
router.put('/:id/feedback', (req, res, next) => {
  try {
    const { helpful } = req.body;
    if (typeof helpful !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: 'Invalid feedback: helpful must be boolean',
      });
    }

    const success = saveFeedback(req.params.id, helpful);
    if (!success) {
      return res.status(404).json({
        success: false,
        error: 'Incident not found',
      });
    }

    recordFeedback(req.params.id, helpful);
    info('Incident feedback recorded', { incident_id: req.params.id, helpful });

    res.json({
      success: true,
      message: 'Feedback saved',
      incident_id: req.params.id,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/incidents/stats
 */
router.get('/stats', (req, res, next) => {
  try {
    const incidents = getIncidents();
    const stats = getCollectionStats();

    const total = incidents.length;
    const critical = incidents.filter(
      (incident) => incident.level === 'critical' || incident.severity === 'high'
    ).length;
    const avgConfidence = Math.round(
      incidents.reduce((sum, incident) => sum + (parseInt(incident.confidence, 10) || 0), 0) /
        Math.max(total, 1)
    );

    const byService = incidents.reduce((acc, incident) => {
      acc[incident.service] = (acc[incident.service] || 0) + 1;
      return acc;
    }, {});

    const bySeverity = incidents.reduce((acc, incident) => {
      const key = incident.severity || 'unknown';
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});

    const bySource = incidents.reduce((acc, incident) => {
      const key = incident.source || 'incident';
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});

    const last7Days = {};
    const now = new Date();
    for (let index = 6; index >= 0; index -= 1) {
      const date = new Date(now);
      date.setDate(now.getDate() - index);
      last7Days[date.toISOString().split('T')[0]] = 0;
    }

    incidents.forEach((incident) => {
      const key = (incident.created_at || incident.timestamp || '').split('T')[0];
      if (last7Days[key] !== undefined) {
        last7Days[key] += 1;
      }
    });

    res.json({
      success: true,
      stats: {
        total,
        critical,
        avgConfidence,
        byService,
        bySeverity,
        bySource,
        last7Days,
        collections: stats,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/incidents/metrics
 * System evaluation metrics
 */
router.get('/metrics', (req, res, next) => {
  try {
    const metrics = getMetrics();
    res.json({
      success: true,
      metrics,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
