ALTER TABLE ticket_history
  DROP CONSTRAINT IF EXISTS ticket_history_action_check;

ALTER TABLE ticket_history
  ADD CONSTRAINT ticket_history_action_check CHECK (
    action IN (
      'created',
      'ticket_edited',
      'status_changed',
      'priority_changed',
      'assignee_changed',
      'comment_added',
      'sla_overdue'
    )
  );
