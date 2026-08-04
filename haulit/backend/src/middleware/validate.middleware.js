const { validationResult } = require('express-validator');
const { AppError } = require('./error.middleware');

/** Place after a chain of express-validator checks to turn failures into a clean 422. */
function handleValidation(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  const first = result.array()[0];
  return next(new AppError(`${first.path}: ${first.msg}`, 422, 'VALIDATION_ERROR'));
}

module.exports = { handleValidation };
