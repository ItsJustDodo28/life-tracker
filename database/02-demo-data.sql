INSERT INTO projects (id, name, status, next_action) VALUES
    (1, 'Docker final project', 'current', 'Build the MySQL image'),
    (2, 'CCNP practice', 'current', 'Review the OSPF lab'),
    (3, 'Cloud portfolio project', 'upcoming', 'Sketch a first architecture'),
    (4, 'Mall network enhancements', 'deferred', 'Review the ACL plan'),
    (5, 'Docker fundamentals', 'completed', NULL);

INSERT INTO tasks (project_id, title, status, due_date, is_pinned) VALUES
    (1, 'Build the MySQL image', 'in_progress', NULL, TRUE),
    (2, 'Review the OSPF lab', 'todo', DATE_ADD(CURRENT_DATE, INTERVAL 2 DAY), FALSE),
    (1, 'Write the restore runbook', 'todo', DATE_ADD(CURRENT_DATE, INTERVAL 6 DAY), FALSE),
    (3, 'Sketch a first architecture', 'todo', DATE_ADD(CURRENT_DATE, INTERVAL 21 DAY), TRUE),
    (5, 'Finish the Docker coursework', 'done', NULL, FALSE);
