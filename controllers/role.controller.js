const { listRolesService } = require("../services/role.services");
const { handle } = require("./handle");

const list = handle(() => listRolesService());

module.exports = { list };
