import jwt from 'jsonwebtoken';
import { JWT_SECRET as SECRET } from '../lib/secret.js';
import db from '../db.js';

export function requireAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin' && !req.user.isAdmin)
      return res.status(403).json({ error: 'Forbidden' });
    // Read the role from the database so removals and role changes apply immediately
    const admin = db.prepare('SELECT admin_role FROM users WHERE id=? AND is_admin=1').get(req.user.id);
    if (!admin) return res.status(403).json({ error: 'Forbidden' });
    req.user.adminRole = admin.admin_role;
    next();
  });
}

// Flexible role guard: requireRole('admin', 'staff')
export function requireRole(...roles) {
  return (req, res, next) => {
    requireAuth(req, res, () => {
      const userRole = req.user.role || (req.user.isAdmin ? 'admin' : 'customer');
      if (!roles.includes(userRole))
        return res.status(403).json({ error: 'Forbidden' });
      next();
    });
  };
}

// Guard specific admin sub-roles: 'owner' | 'manager' | 'accountant'
export function requireAdminRole(...adminRoles) {
  return (req, res, next) => {
    requireAdmin(req, res, () => {
      if (!adminRoles.includes(req.user.adminRole))
        return res.status(403).json({ error: 'Forbidden: insufficient admin role' });
      next();
    });
  };
}
