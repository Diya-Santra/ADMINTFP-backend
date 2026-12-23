const {
  listTaskTemplatesService,
  getTaskTemplateService,
  createTaskTemplateService,
  updateTaskTemplateService,
  setTaskTemplateActiveService,
} = require("../services/taskTemplate.services");
const { handle, actorOf } = require("./handle");

// ?active=true | false; anything else lists all.
const parseActiveFilter = (value) => {
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return undefined;
};

const list = handle((req) =>
  listTaskTemplatesService({ active: parseActiveFilter(req.query.active) }),
);

const getOne = handle((req) => getTaskTemplateService(req.params.id));

const create = handle(
  (req) => createTaskTemplateService(req.body || {}, actorOf(req), req.ip),
  201,
);

const update = handle((req) =>
  updateTaskTemplateService(req.params.id, req.body || {}, actorOf(req), req.ip),
);

const setActive = handle((req) =>
  setTaskTemplateActiveService(req.params.id, req.body || {}, actorOf(req), req.ip),
);

const deleteNotAllowed = (req, res) =>
  res.status(405).json({
    success: false,
    error: "METHOD_NOT_ALLOWED",
    message: "Task templates cannot be deleted; deactivate them instead",
  });

module.exports = { list, getOne, create, update, setActive, deleteNotAllowed };
