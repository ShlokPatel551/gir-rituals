/** Express 4 does not catch errors thrown in async handlers: without this they stop the whole server. */
export const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
