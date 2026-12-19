const { getPool } = require("../config/db");

const roleError = (statusCode, error, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.error = error;
  return err;
};

const pool = () => {
  const p = getPool();
  if (!p) {
    throw roleError(503, "DB_UNAVAILABLE", "Database is not connected");
  }
  return p;
};

const toRole = (row) => ({
  id: row.role_id,
  name: row.role_name,
});

// Active roles only, ordered by name for the admin dropdown.
const listRolesService = async () => {
  const { rows } = await pool().query(
    `SELECT role_id, role_name
       FROM role
      WHERE discontinued_at IS NULL
      ORDER BY role_name ASC`,
  );
  return rows.map(toRole);
};

// Find a live role ignoring case and surrounding spaces; return the stored name.
const findActiveRoleName = async (client, name) => {
  const { rows } = await client.query(
    `SELECT role_name FROM role
      WHERE LOWER(TRIM(role_name)) = LOWER($1)
        AND discontinued_at IS NULL
      LIMIT 1`,
    [name],
  );
  if (!rows.length) return null;
  return rows[0].role_name;
};

module.exports = { listRolesService, findActiveRoleName };
