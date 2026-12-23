const {
  listNeedsReassigningService,
  resetPasswordService,
  deactivateUserService,
  reactivateUserService,
} = require("../services/user.services");
const { handle, actorOf } = require("./handle");

const needsReassigning = handle((req) =>
  listNeedsReassigningService({ userId: req.query.userId }),
);

const resetPassword = handle((req, res) => {
  // The response carries a temporary password: never cache it.
  res.set("Cache-Control", "no-store");
  return resetPasswordService(req.params.id, req.body || {}, actorOf(req), req.ip);
});

const deactivate = handle((req) =>
  deactivateUserService(req.params.id, req.body || {}, actorOf(req), req.ip),
);

// Body is optional: with no body (or no JSON), req.body is undefined -> {}.
const reactivate = handle((req) =>
  reactivateUserService(req.params.id, req.body || {}, actorOf(req), req.ip),
);

module.exports = { needsReassigning, resetPassword, deactivate, reactivate };
