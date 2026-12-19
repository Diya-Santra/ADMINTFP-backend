const { listRolesService } = require("../services/role.services");

// Turn service errors carrying a statusCode into JSON; pass the rest on.
const handle = (fn, successCode = 200) => async (req, res, next) => {
  try {
    const data = await fn(req);
    return res.status(successCode).json({ success: true, data });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        error: error.error,
        message: error.message,
      });
    }
    return next(error);
  }
};

const list = handle(() => listRolesService());

module.exports = { list };
