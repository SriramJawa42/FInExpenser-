export const ROLES = ["admin", "user"];

const MAP = {
  admin: ["tx:own", "dashboard:own", "dashboard:all", "users:manage", "options:manage", "ai:use", "ai:manage", "audit:own", "audit:all", "profile:edit"],
  user: ["tx:own", "dashboard:own", "ai:use", "audit:own", "profile:edit"],
};

export const can = (role, permission) => (MAP[role] || []).includes(permission);
