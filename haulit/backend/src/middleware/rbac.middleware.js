const { AppError } = require('./error.middleware');

/** Usage: router.post('/x', requireAuth, requireRole('mover'), handler) */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new AppError('You must be logged in.', 401, 'UNAUTHENTICATED'));
    if (!roles.includes(req.user.role)) {
      return next(new AppError('You do not have permission to do that.', 403, 'FORBIDDEN'));
    }
    return next();
  };
}

module.exports = { requireRole };
