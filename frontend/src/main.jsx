import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { applyRecord, dueLabel, groupTasks, projectStages, request, saveRecord, taskStages } from './model.js';
import './style.css';

function Options({ entries }) {
  return entries.map(([value, label]) => <option key={value} value={value}>{label}</option>);
}

function Editor({ kind, record, projects, busy, error, close, save }) {
  const dialog = useRef(null);
  const task = kind === 'tasks';
  const item = task ? 'task' : 'project';
  const [fields, setFields] = useState(() => task ? {
    title: record?.title ?? '',
    project_id: record?.project_id ?? '',
    due_date: record?.due_date ?? '',
    status: record?.status ?? 'todo',
    is_pinned: record?.is_pinned ?? false,
  } : {
    name: record?.name ?? '',
    status: record?.status ?? 'current',
    next_action: record?.next_action ?? '',
  });

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  function update(event) {
    const { name, value, checked, type } = event.target;
    setFields((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  }

  function submit(event) {
    event.preventDefault();
    const payload = task ? {
      ...fields,
      project_id: fields.project_id ? Number(fields.project_id) : null,
      due_date: fields.due_date || null,
    } : {
      ...fields,
      next_action: fields.next_action.trim() || null,
    };
    save(kind, record?.id, payload);
  }

  return (
    <dialog ref={dialog} aria-labelledby="editor-title" onCancel={(event) => {
      event.preventDefault();
      if (!busy) close();
    }}>
      <form onSubmit={submit}>
        <h2 id="editor-title">{record ? 'Edit ' + item : 'New ' + item}</h2>
        <label>
          {task ? 'Title' : 'Name'}
          <input autoFocus required maxLength={task ? 200 : 160} name={task ? 'title' : 'name'}
            value={task ? fields.title : fields.name} onChange={update} />
        </label>
        {task && (
          <div className="field-pair">
            <label>Deadline<input type="date" min="1000-01-01" max="9999-12-31"
              name="due_date" value={fields.due_date} onChange={update} /></label>
            <label>Project
              <select name="project_id" value={fields.project_id} onChange={update}>
                <option value="">No project</option>
                {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
            </label>
          </div>
        )}
        <label>Status
          <select name="status" value={fields.status} onChange={update}>
            <Options entries={task ? taskStages : projectStages} />
          </select>
        </label>
        {task ? (
          <label className="check-field">
            <input type="checkbox" name="is_pinned" checked={fields.is_pinned} onChange={update} />
            Pin this task
          </label>
        ) : (
          <label>Next action
            <input name="next_action" maxLength={255} value={fields.next_action} onChange={update} />
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="secondary" onClick={close} disabled={busy}>Cancel</button>
          <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save ' + item}</button>
        </div>
      </form>
    </dialog>
  );
}

function TaskRows({ tasks, projectNames, busy, edit, save }) {
  return (
    <ul className="record-list">
      {tasks.map((task) => {
        const done = task.status === 'done';
        const name = projectNames.get(task.project_id);
        return (
          <li className={'record task-record' + (done ? ' record-done' : '')} key={task.id}>
            <button type="button" className="done-button" aria-pressed={done} disabled={busy}
              aria-label={'Toggle completion for ' + task.title}
              onClick={() => save('tasks', task.id, { status: done ? 'todo' : 'done' }, false)}>
              {done ? '✓' : ''}
            </button>
            <div className="record-text">
              <span className="record-title">{task.title}</span>
              <div className="record-meta">
                {name && <span>{name}</span>}
                <span>{dueLabel(task.due_date)}</span>
                {task.status === 'in_progress' && <span>In progress</span>}
              </div>
            </div>
            <div className="row-actions">
              <button type="button" className="quiet pin-button" aria-pressed={task.is_pinned}
                aria-label={'Toggle pin for ' + task.title} disabled={busy}
                onClick={() => save('tasks', task.id, { is_pinned: !task.is_pinned }, false)}>
                {task.is_pinned ? 'Pinned' : 'Pin'}
              </button>
              <button type="button" className="quiet" disabled={busy} aria-label={'Edit ' + task.title}
                onClick={() => edit('tasks', task)}>Edit</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Due({ tasks, projects, busy, edit, save }) {
  const groups = groupTasks(tasks);
  const projectNames = new Map(projects.map(({ id, name }) => [id, name]));
  const props = { projectNames, busy, edit, save };
  const sections = [
    ['pinned', 'Pinned'],
    ['dated', 'By deadline'],
    ['undated', 'No deadline'],
  ];
  return (
    <div className="sections">
      {sections.map(([key, label]) => groups[key].length > 0 && (
        <section className={'section-card section-' + key} key={key}>
          <h3>{label} <span className="count">{groups[key].length}</span></h3>
          <TaskRows tasks={groups[key]} {...props} />
        </section>
      ))}
      {!groups.pinned.length && !groups.dated.length && !groups.undated.length && (
        <p className="empty">No open tasks. Add one with New task.</p>
      )}
      {!!groups.done.length && (
        <details className="section-card completed">
          <summary>Completed <span className="count">{groups.done.length}</span></summary>
          <TaskRows tasks={groups.done} {...props} />
        </details>
      )}
    </div>
  );
}

function Projects({ projects, tasks, busy, edit }) {
  const totals = new Map();
  for (const task of tasks) {
    if (task.project_id && task.status !== 'done') {
      totals.set(task.project_id, (totals.get(task.project_id) ?? 0) + 1);
    }
  }
  return (
    <div className="sections project-sections">
      {projectStages.map(([status, label]) => {
        const records = projects.filter((project) => project.status === status);
        return (
          <section className="section-card" key={status}>
            <h3>{label} <span className="count">{records.length}</span></h3>
            {records.length ? (
              <ul className="record-list">
                {records.map((project) => {
                  const count = totals.get(project.id) ?? 0;
                  return <li className="record project-record" key={project.id}>
                    <div className="record-text">
                      <span className="record-title">{project.name}</span>
                      <p className="next-action">{project.next_action || 'No next action'}</p>
                      <span className="record-meta">{count} open {count === 1 ? 'task' : 'tasks'}</span>
                    </div>
                    <button type="button" className="quiet" disabled={busy} aria-label={'Edit ' + project.name}
                      onClick={() => edit('projects', project)}>Edit</button>
                  </li>;
                })}
              </ul>
            ) : <p className="empty">No projects in this stage.</p>}
          </section>
        );
      })}
    </div>
  );
}

function App() {
  const [view, setView] = useState('due');
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [writeError, setWriteError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      request('tasks', { signal: controller.signal }),
      request('projects', { signal: controller.signal }),
    ]).then(([tasks, projects]) => setData({ tasks, projects }))
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(error.message);
      });
    return () => controller.abort();
  }, [loadAttempt]);

  function edit(kind, record) {
    setWriteError('');
    setEditor({ kind, record });
  }

  async function save(kind, id, fields, closeEditor = true) {
    setBusy(true);
    setWriteError('');
    try {
      const saved = await saveRecord(kind, id, fields);
      setData((current) => ({ ...current, [kind]: applyRecord(current[kind], saved) }));
      if (closeEditor) setEditor(null);
    } catch (error) {
      setWriteError(error.message);
    } finally {
      setBusy(false);
    }
  }

  const due = view === 'due';
  const date = new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date());

  return (
    <>
      <header className="topbar">
        <div className="page-width header-content">
          <div className="brand"><span className="brand-mark" aria-hidden="true">✓</span>Life Tracker</div>
          <nav aria-label="Tracker views">
            <button type="button" aria-pressed={due} onClick={() => setView('due')}>Due</button>
            <button type="button" aria-pressed={!due} onClick={() => setView('projects')}>Projects</button>
          </nav>
        </div>
      </header>
      <main className="page-width">
        <div className="view-header">
          <div>
            {due && <p className="today">{date}</p>}
            <h1>{due ? 'Due' : 'Projects'}</h1>
          </div>
          <button type="button" className="primary" disabled={!data || busy}
            onClick={() => edit(due ? 'tasks' : 'projects', null)}>+ {due ? 'New task' : 'New project'}</button>
        </div>
        {loadError ? (
          <div className="load-error" role="alert">
            <p>{loadError}</p>
            <button type="button" className="secondary" onClick={() => {
              setLoadError('');
              setLoadAttempt((value) => value + 1);
            }}>Try again</button>
          </div>
        ) : data ? (
          <>
            {!editor && writeError && <p className="error" role="alert">{writeError}</p>}
            {due ? <Due {...data} busy={busy} edit={edit} save={save} /> :
              <Projects {...data} busy={busy} edit={edit} />}
          </>
        ) : <p className="empty" role="status">Loading Life Tracker…</p>}
      </main>
      {editor && <Editor {...editor} projects={data.projects} busy={busy} error={writeError}
        close={() => setEditor(null)} save={save} />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
