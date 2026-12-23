const httpError = (statusCode, error, message, field) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.error = error;
  if (field !== undefined && field !== null) {
    err.fields = { [field]: message };
  }
  return err;
};

module.exports = { httpError };
