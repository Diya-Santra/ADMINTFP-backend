// Who made the change, stored in created_by / updated_by / system_log.
const actorOf = (req) => req.user.email || String(req.user.userId);

// Turn service errors carrying a statusCode into JSON; pass the rest on.
const handle = (fn, successCode = 200) => async (req, res, next) => {
  try {
    const data = await fn(req, res);
    return res.status(successCode).json({ success: true, data });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        error: error.error,
        message: error.message,
        fields: error.fields,
      });
    }
    return next(error);
  }
};

module.exports = { handle, actorOf };
