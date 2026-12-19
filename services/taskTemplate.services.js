const { getPool } = require("../config/db");
const { findActiveRoleName } = require("./role.services");

// Columns returned to the admin UI. The linked state is the first case_status
// row pointing at this template, so two states never duplicate a template.
const SELECT_TEMPLATE = `
  SELECT t.task_type_id, t.task_type_code, t.label, t.description, t.role_required,
         t.is_active, t.discontinued_by, t.discontinued_at,
         t.created_by, t.creation_timestamp,
         t.updated_by, t.updation_timestamp,
         (SELECT cs.status_id FROM case_status cs
           WHERE cs.task_type_id = t.task_type_id
           ORDER BY cs.status_id ASC LIMIT 1) AS state_id,
         (SELECT cs.label FROM case_status cs
           WHERE cs.task_type_id = t.task_type_id
           ORDER BY cs.status_id ASC LIMIT 1) AS state_label
    FROM s_task t`;

const MAX_LABEL = 100;
const MAX_CODE = 50;

const statusError = (statusCode, error, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.error = error;
  return err;
};

const pool = () => {
  const p = getPool();
  if (!p) {
    throw statusError(503, "DB_UNAVAILABLE", "Database is not connected");
  }
  return p;
};

const toTaskTemplate = (row) => ({
  id: row.task_type_id,
  code: row.task_type_code,
  label: row.label,
  description: row.description,
  role: row.role_required,
  state:
    row.state_id === null
      ? null
      : { id: row.state_id, label: row.state_label },
  isActive: row.is_active === 1,
  discontinuedBy: row.discontinued_by,
  discontinuedAt: row.discontinued_at,
  createdBy: row.created_by,
  createdAt: row.creation_timestamp,
  updatedBy: row.updated_by,
  updatedAt: row.updation_timestamp,
});

// ---------- validation ----------

const parseId = (id) => {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) {
    throw statusError(400, "VALIDATION_ERROR", "Template id must be a positive integer");
  }
  return n;
};

const parseLabel = (label) => {
  if (typeof label !== "string" || !label.trim()) {
    throw statusError(400, "VALIDATION_ERROR", "Label is required");
  }
  const clean = label.trim().replace(/\s+/g, " ");
  if (clean.length > MAX_LABEL) {
    throw statusError(400, "VALIDATION_ERROR", `Label must be at most ${MAX_LABEL} characters`);
  }
  return clean;
};

const parseCode = (code) => {
  if (typeof code !== "string" || !code.trim()) {
    throw statusError(400, "VALIDATION_ERROR", "Code is required");
  }
  if (!/^[A-Za-z0-9_]+$/.test(code)) {
    throw statusError(
      400,
      "VALIDATION_ERROR",
      "Code must contain only letters, digits and underscores",
    );
  }
  if (code.length > MAX_CODE) {
    throw statusError(400, "VALIDATION_ERROR", `Code must be at most ${MAX_CODE} characters`);
  }
  return code;
};

const parseDescription = (value) => {
  if (value === null) return null;
  if (typeof value !== "string") {
    throw statusError(400, "VALIDATION_ERROR", "Description must be a string");
  }
  return value.trim() || null;
};

const parseStateId = (value) => {
  if (value === null) return null;
  if (typeof value === "boolean") {
    throw statusError(400, "VALIDATION_ERROR", "stateId must be a positive integer or null");
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw statusError(400, "VALIDATION_ERROR", "stateId must be a positive integer or null");
  }
  return n;
};

const parseIsActive = (value) => {
  if (typeof value !== "boolean") {
    throw statusError(400, "VALIDATION_ERROR", "isActive must be true or false");
  }
  return value;
};

const parseRoleInput = (value) => {
  if (typeof value !== "string" || !value.trim()) {
    throw statusError(400, "VALIDATION_ERROR", "Role is required");
  }
  return value.trim();
};

const resolveActiveRole = async (client, name) => {
  const canonical = await findActiveRoleName(client, name);
  if (!canonical) {
    throw statusError(400, "VALIDATION_ERROR", `Role ${name} does not exist`);
  }
  return canonical;
};

// Labels are unique ignoring case and surrounding spaces; the DB only enforces
// code uniqueness.
const assertLabelFree = async (client, label, exceptId = null) => {
  const { rows } = await client.query(
    `SELECT task_type_id FROM s_task
      WHERE LOWER(TRIM(label)) = LOWER($1)
        AND ($2::int IS NULL OR task_type_id <> $2)
      LIMIT 1`,
    [label, exceptId],
  );
  if (rows.length) {
    throw statusError(409, "DUPLICATE_LABEL", `A task template named "${label}" already exists`);
  }
};

const assertCodeFree = async (client, code) => {
  const { rows } = await client.query(
    "SELECT task_type_id FROM s_task WHERE LOWER(task_type_code) = LOWER($1) LIMIT 1",
    [code],
  );
  if (rows.length) {
    throw statusError(409, "DUPLICATE_CODE", `A task template with code "${code}" already exists`);
  }
};

// Unique-violation race (two admins saving the same code at once).
const mapUniqueViolation = (err) => {
  if (err.code === "23505") {
    if (/code/i.test(err.constraint || "")) {
      return statusError(409, "DUPLICATE_CODE", "A task template with this code already exists");
    }
    return statusError(409, "DUPLICATE_LABEL", "A task template with this name already exists");
  }
  return err;
};

const withTransaction = async (fn) => {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw mapUniqueViolation(err);
  } finally {
    client.release();
  }
};

const fetchOne = async (client, id) => {
  const { rows } = await client.query(`${SELECT_TEMPLATE} WHERE t.task_type_id = $1`, [id]);
  if (!rows.length) {
    throw statusError(404, "NOT_FOUND", `Task template ${id} not found`);
  }
  return toTaskTemplate(rows[0]);
};

const lockOne = async (client, id) => {
  const { rows } = await client.query(
    "SELECT task_type_id, is_active FROM s_task WHERE task_type_id = $1 FOR UPDATE",
    [id],
  );
  if (!rows.length) {
    throw statusError(404, "NOT_FOUND", `Task template ${id} not found`);
  }
  return rows[0];
};

// Lock the case state and check it can be linked to this template.
const lockStateForLink = async (client, stateId, templateId) => {
  const { rows } = await client.query(
    `SELECT status_id, is_active, task_type_id
       FROM case_status
      WHERE status_id = $1
      FOR UPDATE`,
    [stateId],
  );
  if (!rows.length) {
    throw statusError(400, "VALIDATION_ERROR", `Case state ${stateId} does not exist`);
  }
  const state = rows[0];
  if (state.is_active !== 1) {
    throw statusError(400, "VALIDATION_ERROR", `Case state ${stateId} is inactive`);
  }
  if (state.task_type_id !== null && state.task_type_id !== templateId) {
    throw statusError(
      409,
      "STATE_TAKEN",
      `Case state ${stateId} already creates task template ${state.task_type_id}`,
    );
  }
  return state;
};

// Link a state to a template: clear old links of this template, then set the
// new one (or clear all when stateId is null). `undefined` means leave alone.
const linkState = async (client, templateId, stateId, isActive, actor) => {
  if (stateId === undefined) return;

  if (stateId === null) {
    await client.query(
      `UPDATE case_status
          SET task_type_id = NULL, triggers_task = 0,
              updated_by = $1, updation_timestamp = NOW()
        WHERE task_type_id = $2`,
      [actor, templateId],
    );
    return;
  }

  await lockStateForLink(client, stateId, templateId);

  await client.query(
    `UPDATE case_status
        SET task_type_id = NULL, triggers_task = 0,
            updated_by = $1, updation_timestamp = NOW()
      WHERE task_type_id = $2 AND status_id <> $3`,
    [actor, templateId, stateId],
  );

  await client.query(
    `UPDATE case_status
        SET task_type_id = $1, triggers_task = $2,
            updated_by = $3, updation_timestamp = NOW()
      WHERE status_id = $4`,
    [templateId, isActive ? 1 : 0, actor, stateId],
  );
};

// ---------- services ----------

// `active`: undefined = all, true = active only, false = inactive only.
const listTaskTemplatesService = async ({ active } = {}) => {
  const params = [];
  let where = "";
  if (active !== undefined) {
    params.push(active ? 1 : 0);
    where = " WHERE t.is_active = $1";
  }
  const { rows } = await pool().query(
    `${SELECT_TEMPLATE}${where}
     ORDER BY t.is_active DESC, t.label ASC, t.task_type_id ASC`,
    params,
  );
  return rows.map(toTaskTemplate);
};

const getTaskTemplateService = async (id) => fetchOne(pool(), parseId(id));

const createTaskTemplateService = async (body, actor) => {
  const label = parseLabel(body.label);
  const code = parseCode(body.code);
  const description =
    body.description === undefined ? null : parseDescription(body.description);
  const roleInput = parseRoleInput(body.role);
  const hasState = body.stateId !== undefined;
  const stateId = hasState ? parseStateId(body.stateId) : undefined;

  return withTransaction(async (client) => {
    const role = await resolveActiveRole(client, roleInput);
    await assertLabelFree(client, label);
    await assertCodeFree(client, code);

    const { rows } = await client.query(
      `INSERT INTO s_task (task_type_code, label, description, role_required, is_active, created_by)
       VALUES ($1, $2, $3, $4, 1, $5)
       RETURNING task_type_id`,
      [code, label, description, role, actor],
    );
    const id = rows[0].task_type_id;
    await linkState(client, id, stateId, true, actor);
    return fetchOne(client, id);
  });
};

// Rename, change description, change role or relink state. The code is the
// stable key other code relies on, so it cannot be changed here.
const updateTaskTemplateService = async (id, body, actor) => {
  const templateId = parseId(id);

  if (body.code !== undefined) {
    throw statusError(400, "VALIDATION_ERROR", "Code cannot be changed after creation");
  }
  if (body.isActive !== undefined) {
    throw statusError(
      400,
      "VALIDATION_ERROR",
      "Use PATCH /:id/active to activate or deactivate a template",
    );
  }

  const sets = [];
  const params = [];
  const add = (column, value) => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };

  let label;
  if (body.label !== undefined) {
    label = parseLabel(body.label);
    add("label", label);
  }
  if (body.description !== undefined) add("description", parseDescription(body.description));

  const hasRole = body.role !== undefined;
  const roleInput = hasRole ? parseRoleInput(body.role) : undefined;
  const hasState = body.stateId !== undefined;
  const stateId = hasState ? parseStateId(body.stateId) : undefined;

  if (!sets.length && !hasRole && !hasState) {
    throw statusError(
      400,
      "VALIDATION_ERROR",
      "Nothing to update: send label, description, role or stateId",
    );
  }

  return withTransaction(async (client) => {
    const current = await lockOne(client, templateId);
    if (label !== undefined) await assertLabelFree(client, label, templateId);
    if (hasRole) {
      const role = await resolveActiveRole(client, roleInput);
      add("role_required", role);
    }

    add("updated_by", actor);
    sets.push("updation_timestamp = NOW()");
    params.push(templateId);
    await client.query(
      `UPDATE s_task SET ${sets.join(", ")} WHERE task_type_id = $${params.length}`,
      params,
    );

    if (hasState) {
      await linkState(client, templateId, stateId, current.is_active === 1, actor);
    }
    return fetchOne(client, templateId);
  });
};

const setTaskTemplateActiveService = async (id, body, actor) => {
  const templateId = parseId(id);
  const isActive = parseIsActive(body.isActive);

  return withTransaction(async (client) => {
    const current = await lockOne(client, templateId);

    if ((current.is_active === 1) === isActive) {
      return fetchOne(client, templateId); // already in that state
    }

    if (!isActive) {
      await client.query(
        `UPDATE s_task
            SET is_active = 0, discontinued_by = $1, discontinued_at = NOW(),
                updated_by = $1, updation_timestamp = NOW()
          WHERE task_type_id = $2`,
        [actor, templateId],
      );
      // Keep task_type_id so reactivating restores the link.
      await client.query(
        `UPDATE case_status
            SET triggers_task = 0, updated_by = $1, updation_timestamp = NOW()
          WHERE task_type_id = $2`,
        [actor, templateId],
      );
    } else {
      await client.query(
        `UPDATE s_task
            SET is_active = 1, discontinued_by = NULL, discontinued_at = NULL,
                updated_by = $1, updation_timestamp = NOW()
          WHERE task_type_id = $2`,
        [actor, templateId],
      );
      await client.query(
        `UPDATE case_status
            SET triggers_task = 1, updated_by = $1, updation_timestamp = NOW()
          WHERE task_type_id = $2`,
        [actor, templateId],
      );
    }
    return fetchOne(client, templateId);
  });
};

module.exports = {
  listTaskTemplatesService,
  getTaskTemplateService,
  createTaskTemplateService,
  updateTaskTemplateService,
  setTaskTemplateActiveService,
};
