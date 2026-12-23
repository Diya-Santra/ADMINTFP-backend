const express = require("express");

const { verifyAuth, requireAdmin } = require("../middleware/auth.middleware");
const {
  needsReassigning,
  resetPassword,
  deactivate,
  reactivate,
} = require("../controllers/user.controller");

const router = express.Router();

router.use(verifyAuth, requireAdmin);

router.get("/needs-reassigning", needsReassigning);
router.post("/:id/reset-password", resetPassword);
router.patch("/:id/deactivate", deactivate);
router.patch("/:id/reactivate", reactivate);

module.exports = router;
