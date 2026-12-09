import { createServer } from 'node:http';

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const invalid = (message) => new RequestError(400, message);

function text(maxLength, nullable = false) {
  return (value, field) => {
    if (nullable && value === null) return null;
    if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
      throw invalid(`${field} must contain 1–${maxLength} characters`);
    }
    return value.trim();
  };
}

function status(...values) {
  return (value) => {
    if (!values.includes(value)) throw invalid(`status must be one of: ${values.join(', ')}`);
    return value;
  };
}

function date(value) {
  if (value === null) return null;
  if (typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value) return value;
  }
  throw invalid('due_date must be a valid YYYY-MM-DD date or null');
}

function id(value) {
  if (!Number.isInteger(value) || value < 1 || value > 4294967295) {
    throw invalid('ID must be a positive MySQL INT UNSIGNED');
  }
  return value;
}

const resources = {
  tasks: {
    required: 'title',
    fields: {
      title: text(200),
      project_id: (value) => value === null ? null : id(value),
      status: status('todo', 'in_progress', 'done'),
      due_date: date,
      is_pinned: (value) => {
        if (typeof value !== 'boolean') throw invalid('is_pinned must be true or false');
        return value;
      },
    },
    order: 'is_pinned DESC, due_date IS NULL, due_date ASC, id ASC',
  },
  projects: {
    required: 'name',
    fields: {
      name: text(160),
      status: status('current', 'upcoming', 'deferred', 'completed'),
      next_action: text(255, true),
    },
    order: "FIELD(status, 'current', 'upcoming', 'deferred', 'completed'), id ASC",
  },
};

async function readFields(request, resource, create) {
  const type = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new RequestError(415, 'Send application/json');

  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 8192) {
      request.resume();
      throw new RequestError(413, 'JSON body exceeds 8 KiB');
    }
    chunks.push(chunk);
  }

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw invalid('Send a valid JSON object');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length) {
    throw invalid('Send a non-empty JSON object');
  }
  if (create && !Object.hasOwn(body, resource.required)) {
    throw invalid(`${resource.required} is required`);
  }

  return Object.entries(body).map(([field, value]) => {
    if (!Object.hasOwn(resource.fields, field)) throw invalid(`Unexpected field: ${field}`);
    return [field, resource.fields[field](value, field)];
  });
}

function send(response, statusCode, body) {
  if (body !== undefined) response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.statusCode = statusCode;
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

function publicRow(table, row) {
  return table === 'tasks' ? { ...row, is_pinned: Boolean(row.is_pinned) } : row;
}

async function getRow(pool, table, columns, rowId) {
  const [rows] = await pool.execute(`SELECT ${columns} FROM ${table} WHERE id = ?`, [rowId]);
  if (!rows.length) throw new RequestError(404, 'Record not found');
  return publicRow(table, rows[0]);
}

async function handle(pool, request, response) {
  const { pathname } = new URL(request.url, 'http://localhost');
  const method = request.method;

  if (pathname === '/api/health' && method === 'GET') {
    try {
      await pool.execute('SELECT (SELECT 1 FROM tasks LIMIT 1), (SELECT 1 FROM projects LIMIT 1)');
      return send(response, 200, { status: 'ok', database: 'reachable' });
    } catch {
      return send(response, 503, { status: 'unavailable', database: 'not ready' });
    }
  }

  const match = pathname.match(/^\/api\/(tasks|projects)(?:\/(\d+))?\/?$/);
  if (!match) throw new RequestError(404, 'Route not found');
  const [, table, rawId] = match;
  const rowId = rawId === undefined ? null : id(Number(rawId));
  const resource = resources[table];
  const columns = ['id', ...Object.keys(resource.fields)].join(', ');
  // Only server-defined table and column names appear in SQL. User values use placeholders.

  if (method === 'GET') {
    if (rowId !== null) return send(response, 200, await getRow(pool, table, columns, rowId));
    const [rows] = await pool.execute(`SELECT ${columns} FROM ${table} ORDER BY ${resource.order}`);
    return send(response, 200, rows.map((row) => publicRow(table, row)));
  }

  if (method === 'POST' && rowId === null) {
    const fields = await readFields(request, resource, true);
    const names = fields.map(([name]) => name).join(', ');
    const placeholders = fields.map(() => '?').join(', ');
    const values = fields.map(([, value]) => value);
    const [result] = await pool.execute(`INSERT INTO ${table} (${names}) VALUES (${placeholders})`, values);
    response.setHeader('Location', `/api/${table}/${result.insertId}`);
    return send(response, 201, await getRow(pool, table, columns, result.insertId));
  }

  if (method === 'PATCH' && rowId !== null) {
    const fields = await readFields(request, resource, false);
    const assignments = fields.map(([name]) => `${name} = ?`).join(', ');
    const values = fields.map(([, value]) => value);
    await pool.execute(`UPDATE ${table} SET ${assignments} WHERE id = ?`, [...values, rowId]);
    return send(response, 200, await getRow(pool, table, columns, rowId));
  }

  if (method === 'DELETE' && rowId !== null) {
    const [result] = await pool.execute(`DELETE FROM ${table} WHERE id = ?`, [rowId]);
    if (!result.affectedRows) throw new RequestError(404, 'Record not found');
    return send(response, 204);
  }

  response.setHeader('Allow', rowId === null ? 'GET, POST' : 'GET, PATCH, DELETE');
  throw new RequestError(405, 'Method not allowed');
}

export function createApi(pool) {
  return createServer({ requestTimeout: 15000 }, async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    try {
      await handle(pool, request, response);
    } catch (error) {
      if (response.destroyed) return;
      if (error instanceof RequestError) return send(response, error.status, { error: error.message });
      if (error.code === 'ER_NO_REFERENCED_ROW_2') {
        return send(response, 400, { error: 'project_id does not exist' });
      }
      console.error('API request failed:', error.code ?? error.name);
      send(response, 500, { error: 'Unable to complete the request' });
    }
  });
}
