#!/usr/bin/env python3
"""Database migration policy for blue/green: every new migration must be safe for the previous backend color.

During a switch the old color keeps running against the schema the new color migrated, so a migration may only
*expand* the schema. Published migrations are frozen by checksum; new ones are checked statement by statement.
Shrinking the schema (contract) is a separate release: a `V*__contract_*.sql` file that drops only what
`contract-allowlist.json` declares, for objects a release before the current one stopped using.

No database is needed; the check reads files only, so it runs in the lint job.
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = "backend/src/main/resources/db/migration"
BASELINE = "backend/ci/migration-baseline.json"
ALLOWLIST = "backend/ci/contract-allowlist.json"
POM = "backend/pom.xml"

SQL_NAME = re.compile(r"^V(\d+(?:_\d+)*)__[a-z0-9_]+\.sql$")
CONF_NAME = re.compile(r"^(V\d+(?:_\d+)*__[a-z0-9_]+\.sql)\.conf$")
CONTRACT_NAME = re.compile(r"^V\d+(?:_\d+)*__contract_[a-z0-9_]+\.sql$")
RELEASE = re.compile(r"^\d+\.\d+\.\d+$")
DOLLAR_QUOTE = re.compile(r"\$(?:[A-Za-z_]\w*)?\$")
DROP_OBJECT = re.compile(r"\bdrop (?!not null\b)(materialized view|\w+)(?: concurrently)?(?: if exists)? ([\w.]+(?:, ?[\w.]+)*)")
ADD_ACTION_NOT_COLUMN = ("constraint", "primary", "unique", "check", "foreign", "exclude", "like")


class PolicyError(Exception):
    """A file the checker cannot read as SQL; never guessed around."""


def version_of(name):
    return tuple(int(part) for part in SQL_NAME.match(name).group(1).split("_"))


def release_of(text):
    return tuple(int(part) for part in text.split("."))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sanitize(sql, keep_literals=False):
    """The SQL with comments removed, string contents emptied and dollar-quote delimiters dropped.

    Dollar-quoted bodies (DO blocks, functions) stay as code because they run statements. Identifier quotes are
    removed so a table name compares the same quoted or not. Literal separators stay inert when preserving values
    for the narrow IN-check expansion proof.
    """
    out, i, n = [], 0, len(sql)
    while i < n:
        c = sql[i]
        if sql.startswith("--", i):
            end = sql.find("\n", i)
            i = n if end < 0 else end
        elif sql.startswith("/*", i):
            depth, i = 1, i + 2
            while depth:
                if i >= n:
                    raise PolicyError("unterminated block comment")
                if sql.startswith("/*", i):
                    depth, i = depth + 1, i + 2
                elif sql.startswith("*/", i):
                    depth, i = depth - 1, i + 2
                else:
                    i += 1
            out.append(" ")
        elif c == "'":
            start = i
            escapes = i > 0 and sql[i - 1] in "eE" and (i == 1 or not (sql[i - 2].isalnum() or sql[i - 2] == "_"))
            i += 1
            while True:
                if i >= n:
                    raise PolicyError("unterminated string literal")
                if escapes and sql[i] == "\\":
                    i += 2
                elif sql.startswith("''", i):
                    i += 2
                elif sql[i] == "'":
                    i += 1
                    break
                else:
                    i += 1
            out.append(sql[start:i].replace(";", "\x00") if keep_literals else "''")
        elif c == '"':
            end = sql.find('"', i + 1)
            if end < 0:
                raise PolicyError("unterminated quoted identifier")
            out.append(sql[i:end + 1].replace(";", "\x00") if keep_literals else sql[i + 1:end])
            i = end + 1
        elif c == "$" and (i == 0 or not (sql[i - 1].isalnum() or sql[i - 1] == "_")) and DOLLAR_QUOTE.match(sql, i):
            i = DOLLAR_QUOTE.match(sql, i).end()
            out.append(" ")
        else:
            out.append(c)
            i += 1
    return "".join(out)


def statements(sql):
    """Lower-cased, whitespace-collapsed pieces split at every `;` (DO bodies split into their statements too)."""
    pieces = (re.sub(r"\s+", " ", piece).strip().lower() for piece in sanitize(sql).split(";"))
    return [piece for piece in pieces if piece]


def bare(name):
    return name.removeprefix("public.")


def split_actions(text):
    actions, depth, start = [], 0, 0
    for i, c in enumerate(text):
        depth += (c == "(") - (c == ")")
        if c == "," and depth == 0:
            actions.append(text[start:i].strip())
            start = i + 1
    actions.append(text[start:].strip())
    return actions


def alter_table(piece):
    match = re.search(r"\balter table (?:only )?(?:if exists )?([\w.]+)(.*)$", piece)
    return (bare(match.group(1)), match.group(2)) if match else (None, "")


def drops(piece):
    """Every object a statement drops, as (kind, table, name)."""
    found = []
    piece = piece.replace("on commit drop", "")
    table, actions = alter_table(piece)
    if table:
        for match in re.finditer(r"\bdrop (?!not null\b)(constraint |column )?(?:if exists )?(\w+)", actions):
            name = match.group(2)
            kind = "constraint" if match.group(1) == "constraint " else "column"
            found.append((name if name in ("default", "identity", "expression") else kind, table, name))
        return found
    for match in DROP_OBJECT.finditer(piece):
        for name in match.group(2).split(","):
            found.append((match.group(1).replace(" ", "_"), "", bare(name.strip())))
    if not found and re.search(r"\bdrop\b(?! not null\b)", piece):
        found.append(("statement", "", piece[:60]))
    return found


def blocked(piece):
    """Reasons a statement is not backward compatible, excluding drops (those are judged separately)."""
    reasons = []
    if re.search(r"(?<!after )(?<!before )(?<!or )\btruncate\b", piece):
        reasons.append("TRUNCATE removes rows the previous color still uses")
    if re.search(r"\brename\b", piece):
        reasons.append("RENAME breaks the previous color, which still uses the old name")
    if re.search(r"\balter (?:column )?\w+ (?:set data )?type\b", piece):
        reasons.append("ALTER COLUMN TYPE rewrites a column the previous color reads and writes")
    if re.search(r"\bset not null\b", piece):
        reasons.append("SET NOT NULL fails writes of the previous color that leave the column empty")
    if re.search(r"\bexecute\b(?! (?:function|procedure)\b)", piece):
        reasons.append("dynamic SQL (EXECUTE) hides statements from this checker; write the statement directly")
    _, actions = alter_table(piece)
    for action in split_actions(actions) if actions else []:
        added = re.match(r"add (?:column )?(?:if not exists )?(\w+)(.*)$", action)
        if added and added.group(1) not in ADD_ACTION_NOT_COLUMN:
            tail = added.group(2)
            if re.search(r"\bnot null\b", tail) and not re.search(r"\bdefault\b|\bgenerated\b|\bserial\b", tail):
                reasons.append(f"ADD COLUMN {added.group(1)} NOT NULL has no DEFAULT; the previous color inserts without it")
    return reasons


def warned(piece):
    reasons = []
    if re.search(r"\badd (?:constraint [\w.]+ )?(?:check|foreign key|unique)\b", piece) and not re.search(r"\bnot valid\b", piece):
        reasons.append("adding a validated constraint can reject writes of the previous color; prefer NOT VALID, then VALIDATE")
    if re.search(r"\bcreate (?:unique )?index\b", piece) and not re.search(r"\bconcurrently\b", piece):
        reasons.append("CREATE INDEX without CONCURRENTLY blocks writes while it builds")
    if re.search(r"(?:^|[\s(])update [\w.]+ set\b|\bdelete from\b", piece):
        reasons.append("bulk data change; the previous color keeps writing while and after it runs")
    if re.search(r"\bdrop not null\b", piece):
        reasons.append("DROP NOT NULL lets the new color store nulls the previous color may not expect")
    return reasons


def excerpt(piece):
    return piece if len(piece) <= 90 else piece[:87] + "..."


class Report:
    def __init__(self):
        self.blocks, self.warnings = [], []

    def block(self, where, why):
        self.blocks.append(f"BLOCK {where}: {why}")

    def warn(self, where, why):
        self.warnings.append(f"WARN  {where}: {why}")


def read_json(path, report, name):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError) as failure:
        report.block(name, f"cannot be read as JSON ({failure})")
        return None


def project_release(root):
    match = re.search(r"<artifactId>stayflow</artifactId>\s*<version>(\d+\.\d+\.\d+)</version>", (root / POM).read_text())
    if not match:
        raise PolicyError(f"{POM} has no project version")
    return release_of(match.group(1))


def load_allowlist(root, report):
    path = root / ALLOWLIST
    data = read_json(path, report, ALLOWLIST) if path.exists() else {"drops": []}
    entries = {}
    for entry in (data or {}).get("drops", []):
        missing = {"kind", "name", "stoppedUsingIn", "migration"} - set(entry)
        if missing:
            report.block(ALLOWLIST, f"entry {entry} lacks {sorted(missing)}")
            continue
        where = f"{ALLOWLIST} {entry['migration']}"
        if not CONTRACT_NAME.match(entry["migration"]):
            report.block(where, "only a V*__contract_*.sql migration may drop declared objects")
        if not RELEASE.match(str(entry["stoppedUsingIn"])):
            report.block(where, f"stoppedUsingIn {entry['stoppedUsingIn']!r} is not a release such as 0.1.12")
        elif release_of(entry["stoppedUsingIn"]) >= project_release(root):
            report.block(where, f"stoppedUsingIn {entry['stoppedUsingIn']} is not an earlier release than the one being built")
        key = (entry["migration"], entry["kind"], bare(entry.get("table", "")), bare(entry["name"]).lower())
        if key in entries:
            report.block(where, f"duplicate entry for {key[1:]}")
        entries[key] = False
    return entries


def expanded_checks(directory, files):
    """Prove literal IN checks only grow; unknown expressions and nontransactional replacements stay blocked."""
    add = re.compile(
        r"\s*alter table ([\w.]+) add constraint (\w+) check\s*\(\s*(\w+) in\s*\("
        r"\s*((?:'[A-Za-z0-9_]+'\s*,\s*)*'[A-Za-z0-9_]+')\s*\)\s*\)\s*(?:not valid)?\s*", re.I)
    known, allowed = {}, set()
    for name in sorted((n for n in files if SQL_NAME.match(n)), key=version_of):
        raw = re.sub(r"\s+", " ", sanitize((directory / name).read_text(), keep_literals=True))
        pieces = [p.strip() for p in raw.split(";") if p.strip()]
        conf = directory / (name + ".conf")
        transactional = not conf.exists() or not re.search(r"executeInTransaction\s*=\s*false", conf.read_text(), re.I)
        # A consecutive DROP / broader ADD / VALIDATE stays atomic within a transactional migration.
        # Other statements still pass through check_statements; a second drop of the same constraint is never exempt.
        file_drops = [item for piece in pieces for item in drops(re.sub(r"\s+", " ", sanitize(piece)).lower())]
        for index in range(len(pieces) - 2) if transactional else ():
            drop = re.fullmatch(r"alter table ([\w.]+) drop constraint (\w+)", pieces[index], re.I)
            replacement = add.fullmatch(pieces[index + 1])
            if drop and replacement:
                table, constraint, column, values = replacement.groups()
                key = (bare(table).lower(), constraint.lower())
                old = known.get(key)
                validate = f"alter table {table} validate constraint {constraint}"
                if ((bare(drop.group(1)).lower(), drop.group(2).lower()) == key and old and old[0] == column.lower() and old[1] < set(re.findall(r"'([^']+)'", values))
                        and pieces[index + 2].lower() == validate.lower()
                        and file_drops.count(("constraint", *key)) == 1):
                    allowed.add((name, "constraint", bare(table), constraint.lower()))
        for piece in pieces:
            for kind, table, target in drops(re.sub(r"\s+", " ", sanitize(piece)).lower()):
                if kind == "constraint":
                    known.pop((table, target), None)
            match = add.fullmatch(piece)
            if match:
                table, constraint, column, values = match.groups()
                known[(bare(table).lower(), constraint.lower())] = (column.lower(), set(re.findall(r"'([^']+)'", values)))
    return allowed


def check(root):
    report = Report()
    directory = root / MIGRATIONS
    baseline_path = root / BASELINE
    baseline = (read_json(baseline_path, report, BASELINE) or {}).get("files", {}) if baseline_path.exists() else {}
    if not baseline_path.exists():
        report.block(BASELINE, "is missing")
    files = {path.name: path for path in directory.iterdir() if path.is_file()}

    for name, expected in sorted(baseline.items()):
        if name not in files:
            report.block(name, "is published (in the baseline) but missing; a published migration is never deleted or renamed")
        elif digest(files[name]) != expected:
            report.block(name, "is published and its content changed; Flyway would refuse the checksum, add a new migration instead")

    fresh = sorted(name for name in files if name not in baseline)
    published = [version_of(name) for name in baseline if SQL_NAME.match(name)]
    ceiling = max(published, default=())
    seen = {}
    allowed = load_allowlist(root, report)
    try:
        expansions = expanded_checks(directory, files)
    except PolicyError as failure:
        report.block(MIGRATIONS, str(failure))
        expansions = set()
    for name in sorted(files):
        if SQL_NAME.match(name):
            other = seen.setdefault(version_of(name), name)
            if other != name:
                report.block(name, f"has the same version as {other}")
    for name in fresh:
        conf = CONF_NAME.match(name)
        if conf:
            if conf.group(1) not in files:
                report.block(name, f"configures {conf.group(1)}, which does not exist")
            continue
        if not SQL_NAME.match(name):
            report.block(name, "is not named V<version>__<snake_case_description>.sql")
            continue
        if version_of(name) <= ceiling:
            report.block(name, "has a version at or below the newest published migration; Flyway does not run it out of order")
        check_statements(files[name], name, allowed, report, expansions)
    for key, used in sorted(allowed.items()):
        if not used:
            report.block(ALLOWLIST, f"{key[0]} is declared to drop {key[1:]} but contains no such drop; remove the entry")
    return report


def check_statements(path, name, allowed, report, expansions=frozenset()):
    try:
        pieces = statements(path.read_text())
    except PolicyError as failure:
        report.block(name, str(failure))
        return
    contract = bool(CONTRACT_NAME.match(name))
    for piece in pieces:
        for reason in blocked(piece):
            report.block(name, f"{reason}: {excerpt(piece)}")
        for reason in warned(piece):
            report.warn(name, f"{reason}: {excerpt(piece)}")
        for kind, table, target in drops(piece):
            key = (name, kind, table, target.lower())
            if key in expansions:
                continue
            if contract and key in allowed:
                allowed[key] = True
            elif contract:
                report.block(name, f"drops {kind} {table + '.' if table else ''}{target}, which {ALLOWLIST} does not declare for it")
            else:
                what = kind if kind == target else f"{kind} {target}"
                report.block(name, f"DROP {what} breaks the previous color; do it in a V*__contract_*.sql release: {excerpt(piece)}")


def freeze(root):
    report = check(root)
    if report.blocks:
        return report, False
    directory = root / MIGRATIONS
    path = root / BASELINE
    files = {item.name: digest(item) for item in sorted(directory.iterdir()) if item.is_file()}
    path.write_text(json.dumps({"files": files}, indent=2) + "\n")
    return report, True


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Check that database migrations are safe for the previous backend color during a blue/green switch.")
    parser.add_argument("--root", type=Path, default=ROOT, help="repository root (default: this checkout)")
    parser.add_argument("command", choices=("check", "freeze"), help="check: judge the tree; freeze: record published files in the baseline")
    args = parser.parse_args(argv)
    try:
        report, done = freeze(args.root) if args.command == "freeze" else (check(args.root), True)
    except PolicyError as failure:
        print(f"BLOCK {failure}", file=sys.stderr)
        return 1
    for line in report.warnings + report.blocks:
        print(line, file=sys.stderr if line.startswith("BLOCK") else sys.stdout)
    if report.blocks:
        print(f"migrations: {len(report.blocks)} blocked", file=sys.stderr)
        return 1
    print(f"migrations: ok ({len(report.warnings)} warning(s))" + (", baseline written" if args.command == "freeze" and done else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
