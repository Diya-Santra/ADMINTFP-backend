const { handle } = require("./handle");
const { listAuditLogsService } = require("../services/auditLog.services");

const list = handle((req) => listAuditLogsService(req.query));

module.exports = { list };
