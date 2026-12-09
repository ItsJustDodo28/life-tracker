export const projectStages = [
  ['current', 'Current'],
  ['upcoming', 'Upcoming'],
  ['deferred', 'Deferred'],
  ['completed', 'Completed'],
];

export const taskStages = [
  ['todo', 'To do'],
  ['in_progress', 'In progress'],
  ['done', 'Done'],
];

export function groupTasks(tasks) {
  const groups = { pinned: [], dated: [], undated: [], done: [] };
  const sorted = [...tasks].sort((a, b) => {
    const aDate = a.due_date ?? '9999-99-99';
    const bDate = b.due_date ?? '9999-99-99';
    return aDate.localeCompare(bDate) || a.id - b.id;
  });
  for (const task of sorted) {
    if (task.status === 'done') groups.done.push(task);
    else if (task.is_pinned) groups.pinned.push(task);
    else if (task.due_date) groups.dated.push(task);
    else groups.undated.push(task);
  }
  return groups;
}

const dateFormat = new Intl.DateTimeFormat('en', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

export function dueLabel(value) {
  return value ? dateFormat.format(new Date(value + 'T00:00:00Z')) : 'No deadline';
}

export async function request(path, options = {}) {
  const response = await fetch('/api/' + path, options);
  const type = response.headers.get('content-type') || '';
  if (!type.includes('application/json')) {
    throw new Error('The API returned an unexpected response. Check the /api/ route.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The API returned HTTP ' + response.status);
  return data;
}

export function saveRecord(kind, id, fields) {
  return request(id ? kind + '/' + id : kind, {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  });
}

export function applyRecord(records, record) {
  if (records.some((item) => item.id === record.id)) {
    return records.map((item) => item.id === record.id ? record : item);
  }
  return [...records, record];
}
