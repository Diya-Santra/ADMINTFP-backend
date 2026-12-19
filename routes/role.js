const express = require("express");

const { verifyAuth, requireRole } = require("../middleware/auth.middleware");
const { list } = require("../controllers/role.controller");

const router = express.Router();

router.use(verifyAuth, requireRole("Admin"));

router.get("/", list);

module.exports = router;
