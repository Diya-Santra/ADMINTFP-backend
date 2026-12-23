const toText = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  return JSON.stringify(value);
};

const writeAuditLog = async (
  client,
  {
    performedBy,
    tableName,
    recordId,
    actionType,
    fieldChanged = null,
    oldValue = null,
    newValue = null,
    reason = null,
    ipAddress = null,
  },
) => {
  const performedByText = String(performedBy).slice(0, 100);
  let ipText = null;
  if (ipAddress) {
    ipText = String(ipAddress).slice(0, 45);
  }

  return client.query(
    `INSERT INTO system_log
       (performed_by, table_name, record_id, action_type, field_changed,
        old_value, new_value, reason, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      performedByText,
      tableName,
      recordId,
      actionType,
      toText(fieldChanged),
      toText(oldValue),
      toText(newValue),
      toText(reason),
      ipText,
    ],
  );
};

const writeCreateLog = async (
  client,
  { performedBy, tableName, recordId, newRow, ipAddress = null },
) =>
  writeAuditLog(client, {
    performedBy,
    tableName,
    recordId,
    actionType: "CREATE",
    fieldChanged: null,
    oldValue: null,
    newValue: newRow,
    reason: null,
    ipAddress,
  });

const writeChangeLogs = async (
  client,
  { performedBy, tableName, recordId, actionType, oldRow, newRow, fields, ipAddress = null },
) => {
  for (const field of fields) {
    const oldValue = oldRow[field];
    const newValue = newRow[field];
    if (toText(oldValue) === toText(newValue)) continue;
    await writeAuditLog(client, {
      performedBy,
      tableName,
      recordId,
      actionType,
      fieldChanged: field,
      oldValue,
      newValue,
      ipAddress,
    });
  }
};

module.exports = { writeAuditLog, writeCreateLog, writeChangeLogs };
