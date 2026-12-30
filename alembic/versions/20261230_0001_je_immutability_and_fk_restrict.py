"""JE immutability triggers, FK ON DELETE RESTRICT, and idempotency request_hash.

Revision ID: 20261230_0001
Revises:
Create Date: 2026-12-30
"""
from __future__ import annotations

from alembic import op

revision = "20261230_0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Replace ON DELETE CASCADE with ON DELETE RESTRICT on accounting_journal_lines if table exists.
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('eemp.accounting_journal_lines') IS NOT NULL THEN
                ALTER TABLE eemp.accounting_journal_lines
                    DROP CONSTRAINT IF EXISTS accounting_journal_lines_journal_entry_id_fkey;
                ALTER TABLE eemp.accounting_journal_lines
                    ADD CONSTRAINT accounting_journal_lines_journal_entry_id_fkey
                    FOREIGN KEY (journal_entry_id)
                    REFERENCES eemp.accounting_journal_entries(id)
                    ON DELETE RESTRICT;
            END IF;
        END $$;
        """
    )
    # 2. Immutability trigger blocking DELETE on all JEs and UPDATE on posted JEs/lines.
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('eemp.accounting_journal_entries') IS NOT NULL THEN
                CREATE OR REPLACE FUNCTION eemp.fn_prevent_posted_je_mutation()
                RETURNS TRIGGER AS $fn$
                DECLARE
                    v_status TEXT;
                BEGIN
                    IF TG_TABLE_NAME = 'accounting_journal_entries' THEN
                        IF TG_OP = 'DELETE' THEN
                            RAISE EXCEPTION 'Journal entry % cannot be deleted; post a reversal entry instead.', OLD.id;
                        END IF;
                        IF TG_OP = 'UPDATE' AND OLD.status = 'posted' THEN
                            RAISE EXCEPTION 'Posted journal entry % is immutable; post a reversal entry instead.', OLD.id;
                        END IF;
                        RETURN NEW;
                    END IF;
                    IF TG_TABLE_NAME = 'accounting_journal_lines' THEN
                        SELECT status INTO v_status
                          FROM eemp.accounting_journal_entries
                         WHERE id = OLD.journal_entry_id;
                        IF v_status = 'posted' THEN
                            RAISE EXCEPTION 'Lines of posted journal entry % are immutable.', OLD.journal_entry_id;
                        END IF;
                        RETURN COALESCE(NEW, OLD);
                    END IF;
                    RETURN COALESCE(NEW, OLD);
                END;
                $fn$ LANGUAGE plpgsql;

                IF NOT EXISTS (
                    SELECT 1 FROM pg_trigger
                    WHERE tgname = 'trg_acc_je_immutable'
                      AND tgrelid = 'eemp.accounting_journal_entries'::regclass
                ) THEN
                    CREATE TRIGGER trg_acc_je_immutable
                    BEFORE UPDATE OR DELETE ON eemp.accounting_journal_entries
                    FOR EACH ROW
                    EXECUTE FUNCTION eemp.fn_prevent_posted_je_mutation();
                END IF;

                IF NOT EXISTS (
                    SELECT 1 FROM pg_trigger
                    WHERE tgname = 'trg_acc_jl_immutable'
                      AND tgrelid = 'eemp.accounting_journal_lines'::regclass
                ) THEN
                    CREATE TRIGGER trg_acc_jl_immutable
                    BEFORE UPDATE OR DELETE ON eemp.accounting_journal_lines
                    FOR EACH ROW
                    EXECUTE FUNCTION eemp.fn_prevent_posted_je_mutation();
                END IF;
            END IF;
        END $$;
        """
    )
    # 3. Optional request_hash column on accounting_idempotency for explicit indexing/auditing.
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('eemp.accounting_idempotency') IS NOT NULL THEN
                ALTER TABLE eemp.accounting_idempotency
                    ADD COLUMN IF NOT EXISTS request_hash TEXT NOT NULL DEFAULT '';
            END IF;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_acc_jl_immutable ON eemp.accounting_journal_lines;")
    op.execute("DROP TRIGGER IF EXISTS trg_acc_je_immutable ON eemp.accounting_journal_entries;")
    op.execute("DROP FUNCTION IF EXISTS eemp.fn_prevent_posted_je_mutation();")
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('eemp.accounting_journal_lines') IS NOT NULL THEN
                ALTER TABLE eemp.accounting_journal_lines
                    DROP CONSTRAINT IF EXISTS accounting_journal_lines_journal_entry_id_fkey;
                ALTER TABLE eemp.accounting_journal_lines
                    ADD CONSTRAINT accounting_journal_lines_journal_entry_id_fkey
                    FOREIGN KEY (journal_entry_id)
                    REFERENCES eemp.accounting_journal_entries(id)
                    ON DELETE CASCADE;
            END IF;
        END $$;
        """
    )
