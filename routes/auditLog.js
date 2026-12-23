const express = require("express");

const { verifyAuth, requireAdmin } = require("../middleware/auth.middleware");
const { list } = require("../controllers/auditLog.controller");

const router = express.Router();

router.use(verifyAuth, requireAdmin);

router.get("/", list);

module.exports = router;
