const {
  listCaseStatusesService,
  getCaseStatusService,
  createCaseStatusService,
  updateCaseStatusService,
  setCaseStatusActiveService,
} = require("../services/caseStatus.services");
const { handle, actorOf } = require("./handle");

// ?active=true | false; anything else lists all.
const parseActiveFilter = (value) => {
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return undefined;
};

const list = handle((req) =>
  listCaseStatusesService({ active: parseActiveFilter(req.query.active) }),
);

const getOne = handle((req) => getCaseStatusService(req.params.id));

const create = handle(
  (req) => createCaseStatusService(req.body || {}, actorOf(req), req.ip),
  201,
);

const update = handle((req) =>
  updateCaseStatusService(req.params.id, req.body || {}, actorOf(req), req.ip),
);

const setActive = handle((req) =>
  setCaseStatusActiveService(req.params.id, req.body || {}, actorOf(req), req.ip),
);

const deleteNotAllowed = (req, res) =>
  res.status(405).json({
    success: false,
    error: "METHOD_NOT_ALLOWED",
    message: "Case statuses cannot be deleted; deactivate them instead",
  });

module.exports = { list, getOne, create, update, setActive, deleteNotAllowed };
