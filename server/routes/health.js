import mongoose from 'mongoose';

export function createHealthHandler(getUptime = () => process.uptime()) {
  return (_req, res) => res.json({ status: 'ok', uptime: getUptime() });
}

export function createReadinessHandler(getReadyState = () => mongoose.connection.readyState) {
  return (_req, res) => {
    if (getReadyState() !== 1) {
      return res.status(503).json({ status: 'error', database: 'unavailable' });
    }
    return res.json({ status: 'ok' });
  };
}
