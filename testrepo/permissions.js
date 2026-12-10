export const ROLES = ["admin", "user"];

const MAP = {
  admin: ["tx:own", "dashboard:own", "dashboard:all", "users:manage", "options:manage", "audit:own", "audit:all", "profile:edit"],
  user: ["tx:own", "dashboard:own", "audit:own", "profile:edit"],
};

export const can = (role, permission) => (MAP[role] || []).includes(permission);
