/** Thrown deliberately by application code; anything else is a bug. */
class AppError extends Error {
  constructor(message, statusCode = 400, code = 'BAD_REQUEST') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
  }
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.isOperational) {
    return res.status(err.statusCode).json({ error: { message: err.message, code: err.code } });
  }

  // Postgres unique-violation, surfaced as a clean 409 instead of a 500 wall of text
  if (err.code === '23505') {
    return res.status(409).json({ error: { message: 'That record already exists.', code: 'DUPLICATE' } });
  }

  // eslint-disable-next-line no-console
  console.error('Unhandled error:', err);
  return res.status(500).json({ error: { message: 'Something went wrong. Please try again.', code: 'INTERNAL' } });
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: { message: `No route for ${req.method} ${req.originalUrl}`, code: 'NOT_FOUND' } });
}

module.exports = { AppError, errorHandler, notFoundHandler };
