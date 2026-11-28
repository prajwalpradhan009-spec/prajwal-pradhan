const express = require('express')
const { registerCertificateAccess, getServerlessDatabase } = require('../backend/certificateAccess')

const app = express()
app.set('trust proxy', 1)
registerCertificateAccess(app, getServerlessDatabase)
module.exports = app
