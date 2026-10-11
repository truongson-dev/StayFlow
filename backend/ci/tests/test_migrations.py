"""A new migration may only expand the schema, and a published one never changes."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest

CI = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("ci_migrations", CI / "migrations.py")
policy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(policy)

POM = "<project><parent><artifactId>spring</artifactId><version>4.0.8</version></parent>" \
      "<artifactId>stayflow</artifactId><version>0.1.12</version></project>"
PUBLISHED = "V0_1_5__first.sql"


class Tree(unittest.TestCase):
    """A throwaway repository holding one published migration."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root / policy.MIGRATIONS).mkdir(parents=True)
        (self.root / "backend/ci").mkdir(parents=True)
        (self.root / policy.POM).write_text(POM)
        self.write(PUBLISHED, "create table a (id int primary key);")
        self.freeze_baseline()
        self.allowlist([])

    def write(self, name, sql):
        (self.root / policy.MIGRATIONS / name).write_text(sql)

    def freeze_baseline(self):
        files = {p.name: policy.digest(p) for p in sorted((self.root / policy.MIGRATIONS).iterdir())}
        (self.root / policy.BASELINE).write_text(json.dumps({"files": files}))

    def allowlist(self, drops):
        (self.root / policy.ALLOWLIST).write_text(json.dumps({"drops": drops}))

    def drop_entry(self, **fields):
        entry = {"kind": "column", "table": "a", "name": "old", "stoppedUsingIn": "0.1.11",
                 "migration": "V0_1_6__contract_old.sql"}
        entry.update(fields)
        return entry

    def check(self):
        return policy.check(self.root)

    def blocks(self, sql, name="V0_1_6__next.sql"):
        self.write(name, sql)
        return self.check().blocks

    def warnings(self, sql):
        self.write("V0_1_6__next.sql", sql)
        return self.check().warnings


class StatementRules(Tree):
    def test_every_destructive_statement_is_blocked(self):
        destructive = {
            "drop table": "drop table a;",
            "drop table if exists": "drop table if exists a, b;",
            "drop column": "alter table a drop column c;",
            "drop column without the keyword": "alter table a drop c;",
            "drop column if exists": "alter table a drop column if exists c;",
            "second drop of one statement": "alter table a add column x int, drop column c;",
            "drop constraint": "alter table a drop constraint a_check;",
            "drop default": "alter table a alter column c drop default;",
            "drop index": "drop index a_idx;",
            "drop index concurrently": "drop index concurrently if exists a_idx;",
            "drop view": "drop view v;",
            "drop trigger": "drop trigger t on a;",
            "drop function": "drop function f();",
            "drop schema": "drop schema s cascade;",
            "drop inside a DO block": "do $$ begin alter table a drop column c; end $$;",
            "rename table": "alter table a rename to b;",
            "rename column": "alter table a rename column c to d;",
            "rename constraint": "alter table a rename constraint x to y;",
            "rename index": "alter index i rename to j;",
            "column type": "alter table a alter column c type bigint;",
            "column set data type": "alter table a alter column c set data type bigint;",
            "set not null": "alter table a alter column c set not null;",
            "not null column without default": "alter table a add column c int not null;",
            "not null column among actions": "alter table a add column ok int, add column c int not null;",
            "truncate": "truncate table a;",
            "truncate without TABLE": "truncate a;",
            "dynamic SQL": "do $$ begin execute 'select 1'; end $$;",
        }
        for label, sql in destructive.items():
            with self.subTest(label):
                self.assertTrue(self.blocks(sql), sql)

    def test_expanding_statements_pass_without_findings(self):
        harmless = {
            "new table": "create table b (id int primary key, a_id int references a(id));",
            "nullable column": "alter table a add column c int;",
            "not null column with default": "alter table a add column c int not null default 0;",
            "if not exists": "alter table a add column if not exists c text not null default '';",
            "generated column": "alter table a add column c int generated always as (id * 2) stored not null;",
            "serial": "alter table a add column c serial not null;",
            "concurrent index": "create index concurrently a_c on a (c);",
            "not valid constraint": "alter table a add constraint a_c check (id > 0) not valid;",
            "set default": "alter table a alter column id set default 1;",
            "trigger on truncate": "create trigger t after truncate on a for each statement execute function f();",
            "trigger function call": "create trigger t before insert on a for each row execute function f();",
            "on update cascade": "create table b (a_id int references a(id) on update cascade on delete set null);",
            "temp table dropped at commit": "create temp table t on commit drop as select 1;",
            "comment on a column": "comment on column a.id is 'rename and drop table are only words here';",
        }
        for label, sql in harmless.items():
            with self.subTest(label):
                self.write("V0_1_6__next.sql", sql)
                report = self.check()
                self.assertEqual([], report.blocks, sql)

    def test_literal_check_expansion_can_share_a_transaction_with_additive_schema_changes(self):
        self.write(PUBLISHED, "alter table a add constraint a_kind check (kind in ('OLD','OLDER'));")
        self.freeze_baseline()
        expansion = """alter table a drop constraint a_kind;
            alter table a add constraint a_kind check (kind in ('OLD','OLDER','NEW')) not valid;
            alter table a validate constraint a_kind;"""
        sql = "alter table a add column request_id text;" + expansion + "alter table a alter column ticket_id drop not null;"
        self.assertEqual([], self.blocks(sql))
        for invalid in (
            sql + "alter table a drop constraint a_kind;",
            sql + "alter table a drop column ticket_id;",
            sql.replace("'OLD','OLDER','NEW'", "'OLD','NEW'"),
            sql.replace("validate constraint a_kind", "validate constraint another_check"),
        ):
            with self.subTest(invalid):
                self.assertTrue(self.blocks(invalid))
        self.write("V0_1_6__next.sql.conf", "executeInTransaction=false")
        self.assertTrue(self.blocks(sql))

    def test_literal_check_expansion_preserves_all_previously_valid_values(self):
        self.write(PUBLISHED, "alter table a add constraint a_kind check (kind in ('OLD','OLDER'));")
        self.freeze_baseline()
        expanded = """alter table a drop constraint a_kind;
            alter table a add constraint a_kind check (kind in ('OLD','OLDER','NEW')) not valid;
            alter table a validate constraint a_kind;"""
        self.assertEqual([], self.blocks(expanded))
        for bad in (
            expanded.replace("'OLD','OLDER','NEW'", "'OLD','NEW'"),
            expanded.replace("check (kind in", "check (other in"),
            expanded.replace("'OLDER'", "'older'"),
            expanded.replace("alter table a validate constraint a_kind;", ""),
            expanded + "drop table a;",
            expanded.replace("a_kind", '"a_kind"'),
            expanded.replace(")) not valid", ") or kind = 'UNREVIEWED') not valid"),
        ):
            with self.subTest(bad):
                self.assertTrue(self.blocks(bad))
        self.write("V0_1_6__next.sql.conf", "executeInTransaction=false")
        self.assertTrue(self.blocks(expanded))

    def test_words_in_comments_and_strings_are_not_statements(self):
        sql = """
            -- drop table a; alter table a rename to b;
            /* truncate a; /* nested drop table a; */ still comment */
            insert into a (note) values ('drop table a; it''s fine');
            select E'it\\'s drop table a';
            create table "quoted name" (id int);
        """
        self.assertEqual([], self.blocks(sql))

    def test_review_warnings_do_not_fail_the_check(self):
        warned = {
            "validated constraint": "alter table a add constraint a_c check (id > 0);",
            "unique constraint": "alter table a add constraint a_u unique (id);",
            "foreign key": "alter table a add constraint a_f foreign key (id) references a(id);",
            "index that locks": "create index a_c on a (id);",
            "unique index that locks": "create unique index a_u on a (id);",
            "bulk update": "update a set id = id + 1;",
            "bulk delete": "delete from a;",
            "drop not null": "alter table a alter column id drop not null;",
        }
        for label, sql in warned.items():
            with self.subTest(label):
                self.write("V0_1_6__next.sql", sql)
                report = self.check()
                self.assertEqual([], report.blocks)
                self.assertEqual(1, len(report.warnings), report.warnings)

    def test_unreadable_sql_is_blocked_not_guessed(self):
        for sql in ("select 'open;", "/* open", 'select "open'):
            with self.subTest(sql):
                self.assertTrue(self.blocks(sql))

    def test_findings_name_the_file_and_the_statement(self):
        blocked = self.blocks("create table b (id int);\ndrop table a;")
        self.assertEqual(1, len(blocked))
        self.assertIn("V0_1_6__next.sql", blocked[0])
        self.assertIn("drop table a", blocked[0])


class PublishedFiles(Tree):
    def test_a_clean_tree_with_only_published_files_passes(self):
        self.assertEqual([], self.check().blocks)

    def test_changing_a_published_file_is_blocked(self):
        self.write(PUBLISHED, "create table a (id int primary key, extra int);")
        self.assertTrue(any(PUBLISHED in b and "changed" in b for b in self.check().blocks))

    def test_deleting_a_published_file_is_blocked(self):
        (self.root / policy.MIGRATIONS / PUBLISHED).unlink()
        self.assertTrue(any(PUBLISHED in b and "missing" in b for b in self.check().blocks))

    def test_a_published_file_is_never_judged_by_the_statement_rules(self):
        self.write(PUBLISHED, "drop table old;")
        self.freeze_baseline()
        self.assertEqual([], self.check().blocks)

    def test_a_missing_baseline_is_blocked(self):
        (self.root / policy.BASELINE).unlink()
        self.assertTrue(self.check().blocks)


class NewFiles(Tree):
    def test_a_new_version_must_be_above_every_published_one(self):
        self.assertTrue(any("out of order" in b for b in self.blocks("select 1;", "V0_1_4__late.sql")))
        self.assertTrue(any("out of order" in b for b in self.blocks("select 1;", "V0_1_5__same.sql")))

    def test_versions_compare_as_numbers(self):
        self.write("V0_1_10__ten.sql", "create table t (id int);")
        self.assertEqual([], self.check().blocks)

    def test_two_files_with_one_version_are_blocked(self):
        self.write("V0_1_6__one.sql", "select 1;")
        self.write("V0_1_6__two.sql", "select 1;")
        self.assertTrue(any("same version" in b for b in self.check().blocks))

    def test_a_badly_named_file_is_blocked(self):
        for name in ("v0_1_6__lower.sql", "V0_1_6_single_underscore.sql", "V0_1_6__Upper Case.sql", "notes.txt"):
            with self.subTest(name):
                self.assertTrue(self.blocks("select 1;", name))
                (self.root / policy.MIGRATIONS / name).unlink()

    def test_a_config_file_needs_its_migration(self):
        self.write("V0_1_6__next.sql.conf", "placeholderReplacement=false")
        self.assertTrue(any("does not exist" in b for b in self.check().blocks))
        self.write("V0_1_6__next.sql", "select 1;")
        self.assertEqual([], self.check().blocks)


class ContractReleases(Tree):
    NAME = "V0_1_6__contract_old.sql"
    SQL = "alter table a drop column old;"

    def test_a_declared_drop_in_a_contract_file_passes(self):
        self.allowlist([self.drop_entry()])
        self.assertEqual([], self.blocks(self.SQL, self.NAME))

    def test_an_undeclared_drop_in_a_contract_file_is_blocked(self):
        self.assertTrue(any("does not declare" in b for b in self.blocks(self.SQL, self.NAME)))

    def test_declaring_one_object_does_not_cover_another(self):
        self.allowlist([self.drop_entry(name="other")])
        blocked = self.blocks(self.SQL, self.NAME)
        self.assertTrue(any("does not declare" in b for b in blocked))
        self.assertTrue(any("no such drop" in b for b in blocked))

    def test_every_kind_of_object_is_declared_the_same_way(self):
        cases = [
            ("drop table old;", dict(kind="table", table="", name="old")),
            ("drop table public.old;", dict(kind="table", table="", name="old")),
            ("alter table a drop constraint old;", dict(kind="constraint", name="old")),
            ("drop index old;", dict(kind="index", table="", name="old")),
            ("alter table public.a drop old;", dict(kind="column", name="old")),
            ("alter table a alter column c drop default;", dict(kind="default", name="default")),
        ]
        for sql, fields in cases:
            with self.subTest(sql):
                self.allowlist([self.drop_entry(**fields)])
                self.assertEqual([], self.blocks(sql, self.NAME))

    def test_a_drop_outside_a_contract_file_is_blocked_even_if_declared(self):
        self.allowlist([self.drop_entry(migration="V0_1_6__next.sql")])
        blocked = self.blocks(self.SQL)
        self.assertTrue(any("V*__contract_*" in b for b in blocked))

    def test_a_contract_file_still_cannot_rename_or_retype(self):
        self.allowlist([self.drop_entry()])
        for sql in ("alter table a rename to b;", "alter table a alter column c type bigint;", "truncate a;"):
            with self.subTest(sql):
                self.assertTrue(self.blocks(self.SQL + sql, self.NAME))

    def test_the_release_that_stopped_using_it_must_be_earlier_than_this_one(self):
        for stopped in ("0.1.12", "0.1.13", "0.2.0"):
            with self.subTest(stopped):
                self.allowlist([self.drop_entry(stoppedUsingIn=stopped)])
                self.assertTrue(any("earlier release" in b for b in self.blocks(self.SQL, self.NAME)))
        self.allowlist([self.drop_entry(stoppedUsingIn="0.1.9")])
        self.assertEqual([], self.blocks(self.SQL, self.NAME))

    def test_a_malformed_release_or_entry_is_blocked(self):
        for fields in ({"stoppedUsingIn": "soon"}, {"stoppedUsingIn": "0.1"}):
            with self.subTest(fields):
                self.allowlist([self.drop_entry(**fields)])
                self.assertTrue(self.blocks(self.SQL, self.NAME))
        self.allowlist([{"kind": "column", "name": "old"}])
        self.assertTrue(any("lacks" in b for b in self.check().blocks))

    def test_an_entry_that_drops_nothing_is_blocked(self):
        self.allowlist([self.drop_entry()])
        self.write(self.NAME, "select 1;")
        self.assertTrue(any("no such drop" in b for b in self.check().blocks))

    def test_an_entry_for_a_missing_migration_is_blocked(self):
        self.allowlist([self.drop_entry()])
        self.assertTrue(any("no such drop" in b for b in self.check().blocks))

    def test_a_duplicate_entry_is_blocked(self):
        self.allowlist([self.drop_entry(), self.drop_entry()])
        self.assertTrue(any("duplicate" in b for b in self.blocks(self.SQL, self.NAME)))


class Freezing(Tree):
    def test_freezing_records_clean_new_files_and_protects_them_afterwards(self):
        self.write("V0_1_6__next.sql", "create table b (id int);")
        report, done = policy.freeze(self.root)
        self.assertTrue(done)
        self.assertIn("V0_1_6__next.sql", json.loads((self.root / policy.BASELINE).read_text())["files"])
        self.write("V0_1_6__next.sql", "create table b (id int, c int);")
        self.assertTrue(any("changed" in b for b in self.check().blocks))

    def test_freezing_refuses_a_file_the_rules_block(self):
        self.write("V0_1_6__next.sql", "drop table a;")
        before = (self.root / policy.BASELINE).read_text()
        report, done = policy.freeze(self.root)
        self.assertFalse(done)
        self.assertTrue(report.blocks)
        self.assertEqual(before, (self.root / policy.BASELINE).read_text())


class CommandLine(Tree):
    def test_exit_codes(self):
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(0, policy.main(["--root", str(self.root), "check"]))
            self.write("V0_1_6__next.sql", "drop table a;")
            self.assertEqual(1, policy.main(["--root", str(self.root), "check"]))

    def test_help_needs_no_repository(self):
        with self.assertRaises(SystemExit) as stop, contextlib.redirect_stdout(io.StringIO()):
            policy.main(["--help"])
        self.assertEqual(0, stop.exception.code)


if __name__ == "__main__":
    unittest.main()
