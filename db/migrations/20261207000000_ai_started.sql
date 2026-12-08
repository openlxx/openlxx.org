-- migrate:up
-- A version started from an AI suggestion (#260): the member asked a model
-- for a suggested verse, and saved what the editor held after it. The
-- version is otherwise an ordinary one; this is only shown in its history.
ALTER TABLE versions ADD COLUMN from_ai boolean NOT NULL DEFAULT false;

-- migrate:down
ALTER TABLE versions DROP COLUMN from_ai;
