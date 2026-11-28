const { createHash } = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const { createRateLimiter } = require('./rateLimit');

function registerCertificateAccess(app, getDatabase) {
  const limitRequests = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 8,
    keyFn: request => request.ip,
    message: 'Too many requests. Please try again later.',
  });

  app.post('/api/certificate-access', limitRequests, express.json({ limit: '2kb' }), async (request, response) => {
    response.set('Cache-Control', 'no-store');
    if (!request.is('application/json')) return response.sendStatus(415);
    const { certificate, email } = request.body || {};
    if (certificate !== 'letsupgrade-python-bootcamp') {
      return response.status(400).json({ error: 'Unknown certificate.' });
    }
    const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      return response.status(400).json({ error: 'Enter a valid email address.' });
    }
    try {
      const db = await getDatabase();
      if (!db) return response.sendStatus(503);
      const id = createHash('sha256').update(certificate + '\n' + address).digest('hex');
      await db.collection('certificate_access_requests').updateOne(
        { _id: id },
        { $setOnInsert: { certificate, email: address, status: 'pending', createdAt: new Date() } },
        { upsert: true, writeConcern: { w: 'majority' } }
      );
      return response.status(202).json({ message: 'Request received for review.' });
    } catch {
      return response.status(503).json({ error: 'Unable to record your request right now.' });
    }
  });
}

// Serverless instances reuse their connection between requests.
async function getServerlessDatabase() {
  if (!process.env.MONGODB_URI) return null;
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  }
  return mongoose.connection.db;
}

module.exports = { registerCertificateAccess, getServerlessDatabase };
