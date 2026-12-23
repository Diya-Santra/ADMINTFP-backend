const { getPool } = require("../config/db");
const { httpError } = require("./errors");

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const MAX_PAGE = 1000000;
const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// These fields can hold password hashes or live customer links.
const HIDDEN_FIELDS = ["password_hash", "info_form_link", "upload_link"];

const readParam = (query, field) => {
  const value = query[field];
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw httpError(400, "VALIDATION_ERROR", `${field} must be a single value`, field);
  }
  if (value.trim() === "") return undefined;
  return value;
};

const parsePositiveInt = (value, field) => {
  if (!/^\d+$/.test(value)) {
    throw httpError(400, "VALIDATION_ERROR", `${field} must be a positive integer`, field);
  }
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0 || n > MAX_SAFE_INTEGER) {
    throw httpError(400, "VALIDATION_ERROR", `${field} must be a positive integer`, field);
  }
  return n;
};

const parseDateParam = (value, field) => {
  if (!DATE_PATTERN.test(value)) {
    throw httpError(
      400,
      "VALIDATION_ERROR",
      `${field} must be a real date in YYYY-MM-DD format`,
      field,
    );
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw httpError(
      400,
      "VALIDATION_ERROR",
      `${field} must be a real date in YYYY-MM-DD format`,
      field,
    );
  }
  return value;
};

const escapeLike = (value) => value.replace(/[\\%_]/g, "\\$&");

const buildFilters = (query) => {
  const params = [];
  const conditions = [];

  const tableName = readParam(query, "tableName");
  if (tableName !== undefined) {
    params.push(tableName);
    conditions.push(`table_name = $${params.length}`);
  }

  const recordIdValue = readParam(query, "recordId");
  if (recordIdValue !== undefined) {
    const recordId = parsePositiveInt(recordIdValue, "recordId");
    params.push(recordId);
    conditions.push(`record_id = $${params.length}`);
  }

  const actionType = readParam(query, "actionType");
  if (actionType !== undefined) {
    params.push(actionType);
    conditions.push(`action_type = $${params.length}`);
  }

  const performedBy = readParam(query, "performedBy");
  if (performedBy !== undefined) {
    params.push(`%${escapeLike(performedBy)}%`);
    conditions.push(`performed_by ILIKE $${params.length}`);
  }

  const fromValue = readParam(query, "from");
  let from = null;
  if (fromValue !== undefined) {
    from = parseDateParam(fromValue, "from");
  }

  const toValue = readParam(query, "to");
  let to = null;
  if (toValue !== undefined) {
    to = parseDateParam(toValue, "to");
  }

  if (from !== null && to !== null && from > to) {
    throw httpError(400, "VALIDATION_ERROR", "from must be on or before to", "from");
  }

  if (from !== null) {
    params.push(from);
    conditions.push(`event_timestamp >= $${params.length}::date`);
  }
  if (to !== null) {
    params.push(to);
    conditions.push(`event_timestamp < ($${params.length}::date + INTERVAL '1 day')`);
  }

  return { params, conditions };
};

const toNullableNumber = (value) => {
  if (value === null || value === undefined) return null;
  return Number(value);
};

const toAuditLogItem = (row) => {
  let oldValue = row.old_value;
  let newValue = row.new_value;
  if (HIDDEN_FIELDS.includes(row.field_changed)) {
    if (oldValue !== null) oldValue = "[hidden]";
    if (newValue !== null) newValue = "[hidden]";
  }

  return {
    id: Number(row.log_id),
    timestamp: row.event_timestamp,
    performedBy: row.performed_by,
    tableName: row.table_name,
    recordId: Number(row.record_id),
    actionType: row.action_type,
    fieldChanged: row.field_changed,
    oldValue,
    newValue,
    oldState: row.old_state,
    newState: row.new_state,
    reason: row.reason,
    caseId: toNullableNumber(row.case_id),
    applicationId: toNullableNumber(row.application_id),
    taskId: toNullableNumber(row.task_id),
    ipAddress: row.ip_address,
  };
};

const listAuditLogsService = async (query) => {
  const { params, conditions } = buildFilters(query || {});

  let page = DEFAULT_PAGE;
  const pageValue = readParam(query || {}, "page");
  if (pageValue !== undefined) {
    page = parsePositiveInt(pageValue, "page");
    if (page > MAX_PAGE) page = MAX_PAGE;
  }

  let limit = DEFAULT_LIMIT;
  const limitValue = readParam(query || {}, "limit");
  if (limitValue !== undefined) {
    limit = parsePositiveInt(limitValue, "limit");
    if (limit > MAX_LIMIT) {
      throw httpError(400, "VALIDATION_ERROR", `limit must be at most ${MAX_LIMIT}`, "limit");
    }
  }

  let whereSql = "";
  if (conditions.length > 0) {
    whereSql = ` WHERE ${conditions.join(" AND ")}`;
  }

  const offset = (page - 1) * limit;
  const dataParams = params.slice();
  dataParams.push(limit);
  const limitPlaceholder = `$${dataParams.length}`;
  dataParams.push(offset);
  const offsetPlaceholder = `$${dataParams.length}`;

  const db = getPool();
  if (!db) {
    throw httpError(503, "DB_UNAVAILABLE", "Database is not connected");
  }

  const countResult = await db.query(
    `SELECT COUNT(*)::int AS total FROM system_log${whereSql}`,
    params,
  );
  const rowsResult = await db.query(
    `SELECT log_id, event_timestamp, performed_by, table_name, record_id,
            action_type, field_changed, old_value, new_value,
            old_state, new_state, reason, case_id, application_id, task_id, ip_address
       FROM system_log${whereSql}
      ORDER BY log_id DESC
      LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
    dataParams,
  );

  return {
    items: rowsResult.rows.map(toAuditLogItem),
    page,
    limit,
    total: countResult.rows[0].total,
  };
};

module.exports = { listAuditLogsService };
