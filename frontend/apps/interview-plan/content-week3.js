// Detailed day guides for Week 3 of the plan (Project 1: Superset NL->SQL agent,
// design + MVP). Same shape as content-week1.js and content-week2.js.
// Code lives in ai-portfolio/sql-agent/ and uses a public dataset (UCI credit card
// default, CC BY 4.0) with the Anthropic Python SDK.
window.FDE_CONTENT = Object.assign(window.FDE_CONTENT || {}, {

  // ---------------------------------------------------------------- Sun
  "w3-sun": {
    goal: "Write a one-page design for Project 1, an agent that turns plain-English questions into SQL and Superset charts, and load a public credit dataset into Postgres.",
    objectives: [
      { t: "Read the Learn section, then fill in the design doc template in sql-agent/DESIGN.md.", tip: "~45 minutes. Decide what the agent will NOT do first: no writes, no personal data, no forecasts. A clear scope is what interviewers look for." },
      { t: "Install Docker Desktop and start Postgres with docker compose up -d.", tip: "Can't run Docker? A free hosted Postgres (Neon, for example) works too: put its URL in ADMIN_DATABASE_URL, and the same host in AGENT_DATABASE_URL." },
      { t: "Add the three database settings to .env and install the packages.", tip: "Two users on purpose: an admin that loads data, and agent_ro, which can only read. The agent only ever gets the second one." },
      { t: "Run python load_data.py and check it prints 30,000 clients and 180,000 statements.", tip: "The plan suggested Lending Club, but that needs a Kaggle login. UCI's credit card default data downloads directly, so anyone can reproduce your project." },
      { t: "Explore for 20 minutes: write 5 SQL queries by hand, including one that joins clients to statements.", tip: "docker compose exec db psql -U postgres credit opens a SQL prompt. You can't judge the agent's SQL until you know the data yourself." },
      { t: "Commit the design doc, docker-compose.yml and load_data.py.", tip: "Check git status first: .env must not be in the list." },
    ],
    learn: [
      { h: "Why NL→SQL is a great FDE project", html: `<p>Almost every company has the same problem: the data is in a warehouse, the questions are in people's heads, and a small analytics team sits in between. A demo that answers one question is easy. The hard parts are the ones customers pay for: knowing what "default rate" means <em>here</em>, refusing unsafe queries, and proving how often the answer is right.</p><p>That's why this project has four parts: an <b>agent</b> that writes SQL, a <b>semantic layer</b> that tells it what the data means, <b>guardrails</b> that limit what it can do, and <b>evals</b> (Week 4) that measure it.</p>` },
      { h: "Defence in depth", html: `<p>Assume the model will one day write a bad query, by mistake or because someone tricked it. Use layers, so no single failure matters:</p><ol><li><b>Database permissions.</b> The agent's user can only read. This is the layer that can't be talked out of anything.</li><li><b>Query checks in code.</b> Parse the SQL and refuse anything that isn't a plain read of known tables.</li><li><b>Limits.</b> A 5-second timeout and a row cap, so one bad join can't take the database down.</li><li><b>The prompt.</b> Useful for quality, never for security.</li></ol>` },
      { h: "The dataset", html: `<p>UCI's <b>Default of Credit Card Clients</b>: 30,000 credit card clients of a bank in Taiwan, with six monthly statements each (April to September 2005) and whether they defaulted the next month. The original is one wide row per client. <code>load_data.py</code> reshapes it into five related tables, because a question that needs no joins doesn't test much.</p><p>It also adds <b>fake</b> names and emails. They give you something to protect in Week 4. Say clearly in your README that they're made up.</p>` },
    ],
    code: [
      { title: "sql-agent/DESIGN.md template", lang: "markdown", src: String.raw`# Ask the credit portfolio: design

## Problem
Risk managers wait days for simple numbers because every question goes through an analyst.

## Users and example questions
- Risk manager: "Which age groups default most?"
- Collections lead: "How many clients were late in September?"

## In scope
Questions about one database, answered with a number, a table or a chart, always showing the SQL.

## Out of scope
Writing data, personal data, forecasts, advice on individual clients.

## How it works
question -> agent -> (semantic layer) -> SQL -> checks -> read-only Postgres -> answer + Superset chart

## What could go wrong
| Risk | What stops it |
|------|---------------|
| Deletes or changes data | read-only user; parser allows SELECT only |
| Slow query overloads the database | 5-second timeout; row limit |
| Wrong definition of a metric | semantic layer; SQL always shown |
| Leaks personal data | column permissions (Week 4) |
| Confidently wrong answer | eval set with gold SQL (Week 4) |

## How I'll know it works
Execution accuracy on 50 questions. Target: __%. Also p50 latency and cost per question.

## Data
UCI Default of Credit Card Clients (CC BY 4.0). Names and emails are synthetic.` },
      { title: "docker-compose.yml", lang: "yaml", src: String.raw`services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: localdev   # local only; never reuse this anywhere public
      POSTGRES_DB: credit
    ports: ["127.0.0.1:5433:5432"]  # 5433 avoids clashing with a Postgres you already run
    volumes: ["pgdata:/var/lib/postgresql/data"]
volumes:
  pgdata:` },
      { title: ".env additions", lang: "text", src: String.raw`# add to .env (already git-ignored since Week 1)
ADMIN_DATABASE_URL=postgresql://postgres:localdev@localhost:5433/credit
AGENT_DATABASE_URL=postgresql://agent_ro:agentdev@localhost:5433/credit
AGENT_DB_PASSWORD=agentdev` },
      { title: "Install and load", lang: "bash", src: String.raw`mkdir -p sql-agent && cd sql-agent
pip install "psycopg[binary]" sqlglot pyyaml requests python-dotenv
docker compose up -d
python load_data.py` },
      { title: "load_data.py", lang: "python", src: String.raw`"""Loads UCI's "Default of Credit Card Clients" (30,000 clients, Taiwan, 2005, CC BY 4.0) into Postgres.

The CSV is one wide row per client. We reshape it into 5 related tables, so questions need real joins,
and add FAKE names and emails, so Week 4 has PII to protect. Safe to rerun: it rebuilds everything.
"""
import csv
import io
import os
import random

import psycopg
import requests
from dotenv import load_dotenv
from psycopg import sql

load_dotenv()
URL = "https://archive.ics.uci.edu/static/public/350/data.csv"
MONTHS = ["2005-09-01", "2005-08-01", "2005-07-01", "2005-06-01", "2005-05-01", "2005-04-01"]  # newest first, as in the CSV
FIRST = ["Alex", "Sam", "Jordan", "Taylor", "Morgan", "Casey", "Riley", "Jamie", "Avery", "Quinn"]
LAST = ["Chen", "Lin", "Wang", "Lee", "Huang", "Wu", "Liu", "Tsai", "Yang", "Hsu"]

DDL = """
DROP TABLE IF EXISTS statements, clients, education_levels, marital_statuses, repayment_codes CASCADE;
CREATE TABLE education_levels  (code int PRIMARY KEY, label text NOT NULL);
CREATE TABLE marital_statuses  (code int PRIMARY KEY, label text NOT NULL);
CREATE TABLE repayment_codes   (code int PRIMARY KEY, label text NOT NULL);
CREATE TABLE clients (
  client_id int PRIMARY KEY, full_name text NOT NULL, email text NOT NULL,
  credit_limit numeric NOT NULL, sex text NOT NULL, age int NOT NULL,
  education_code int REFERENCES education_levels, marital_code int REFERENCES marital_statuses,
  defaulted boolean NOT NULL);
CREATE TABLE statements (
  client_id int REFERENCES clients, month date, repayment_code int REFERENCES repayment_codes,
  bill_amount numeric NOT NULL, paid_amount numeric NOT NULL, PRIMARY KEY (client_id, month));
INSERT INTO education_levels VALUES (0,'unknown'),(1,'graduate school'),(2,'university'),(3,'high school'),(4,'other'),(5,'unknown'),(6,'unknown');
INSERT INTO marital_statuses VALUES (0,'unknown'),(1,'married'),(2,'single'),(3,'other');
INSERT INTO repayment_codes VALUES (-2,'no balance to pay'),(-1,'paid in full'),(0,'revolving: paid the minimum');
INSERT INTO repayment_codes SELECT n, n || ' month(s) late' FROM generate_series(1, 9) AS n;
"""

if __name__ == "__main__":
    print("downloading...")
    response = requests.get(URL, timeout=60)
    response.raise_for_status()
    rows = [{k: int(v) for k, v in r.items()} for r in csv.DictReader(io.StringIO(response.text))]
    rng = random.Random(7)

    with psycopg.connect(os.environ["ADMIN_DATABASE_URL"]) as conn, conn.cursor() as cur:
        cur.execute(DDL)
        with cur.copy("COPY clients FROM STDIN") as copy:
            for r in rows:
                first, last = rng.choice(FIRST), rng.choice(LAST)
                copy.write_row((r["ID"], f"{first} {last}", f"{first}.{last}{r['ID']}@example.com".lower(), r["X1"],
                                "male" if r["X2"] == 1 else "female", r["X5"], r["X3"], r["X4"], bool(r["Y"])))
        with cur.copy("COPY statements FROM STDIN") as copy:
            for r in rows:
                for i, month in enumerate(MONTHS):  # X6-X11 status, X12-X17 bill, X18-X23 payment
                    copy.write_row((r["ID"], month, r[f"X{6 + i}"], r[f"X{12 + i}"], r[f"X{18 + i}"]))

        # The agent gets its own login that can only read, with a 5-second limit on every query.
        cur.execute("SELECT 1 FROM pg_roles WHERE rolname = 'agent_ro'")
        if not cur.fetchone():
            cur.execute("CREATE ROLE agent_ro LOGIN")
        cur.execute(sql.SQL("ALTER ROLE agent_ro PASSWORD {}").format(sql.Literal(os.environ["AGENT_DB_PASSWORD"])))
        cur.execute("ALTER ROLE agent_ro SET default_transaction_read_only = on")
        cur.execute("ALTER ROLE agent_ro SET statement_timeout = '5s'")
        cur.execute("GRANT USAGE ON SCHEMA public TO agent_ro")
        cur.execute("GRANT SELECT ON ALL TABLES IN SCHEMA public TO agent_ro")
        for table in ("clients", "statements"):
            print(table, cur.execute(f"SELECT count(*) FROM {table}").fetchone()[0])` },
    ],
    resources: [
      { t: "UCI: Default of Credit Card Clients dataset", url: "https://archive.ics.uci.edu/dataset/350/default+of+credit+card+clients" },
      { t: "Anthropic: Building effective agents (reread \"When to use agents\")", url: "https://www.anthropic.com/engineering/building-effective-agents" },
      { t: "Postgres: GRANT (what each permission allows)", url: "https://www.postgresql.org/docs/current/sql-grant.html" },
      { t: "Superset: introduction and quickstart", url: "https://superset.apache.org/docs/quickstart" },
    ],
    done: "DESIGN.md is committed with scope, risks and a success metric; Postgres has 30,000 clients and 180,000 statements; you've written 5 queries by hand; .env is not in git.",
    interview: "\"A customer wants to let staff ask questions of their data warehouse in plain English. What do you ask first?\" (Who asks, and what decisions depend on it? Which tables, and who owns the definitions? What must never be shown, and to whom? How will we know an answer is right? What happens when it's wrong?)",
  },

  // ---------------------------------------------------------------- Mon
  "w3-mon": {
    goal: "Build a small semantic layer: descriptions of tables, columns and business metrics that the agent reads before it writes any SQL.",
    objectives: [
      { t: "Read the Learn section: what a semantic layer adds that a schema doesn't.", tip: "~15 minutes." },
      { t: "Add db.py and semantic.yaml, and read every line of the YAML against the data.", tip: "Check one claim yourself, for example: SELECT repayment_code, count(*) FROM statements GROUP BY 1 ORDER BY 1." },
      { t: "Add semantic.py and run it. Read the output as if you were the model.", tip: "Could you write correct SQL from that text alone? Wherever you'd have to guess, add a description." },
      { t: "Add one metric of your own to semantic.yaml, such as a payment ratio.", tip: "Define the edge cases too. What's the ratio when the bill is zero or negative?" },
      { t: "LeetCode: Best Time to Buy and Sell Stock, and Longest Substring Without Repeating Characters." },
    ],
    learn: [
      { h: "A schema says what exists, not what it means", html: `<p>A model can read <code>repayment_code int</code> but can't know that 2 means "two months late" and −2 means "nothing to pay". It will guess, and the guess will often run without an error. <b>Wrong-but-runs is the most dangerous failure in NL→SQL</b>, because nothing looks broken.</p><p>A <b>semantic layer</b> writes that knowledge down once: descriptions, code meanings, join paths, and official definitions of metrics. Tools such as dbt's semantic layer, Cube and LookML do this at company scale. Yours is one YAML file, and the idea is the same.</p>` },
      { h: "The fan-out trap", html: `<p>Each client has 6 statements. If you join <code>clients</code> to <code>statements</code> and then count clients, every client is counted 6 times. Averages get quietly skewed as well. This is called <b>fan-out</b>, and it's the most common SQL mistake people and models both make.</p><p>So the definition of default rate says "never join statements first". One sentence in a semantic layer can fix a whole class of wrong answers.</p>` },
      { h: "Give the model tools, not a data dump", html: `<p>With 5 tables you could paste the whole schema into the prompt. With 500 you can't: it's expensive, and the relevant tables get lost. The pattern that scales is to show a short list of tables up front and offer a <code>describe_table</code> tool for the details. The agent looks up what it needs, as a new analyst would.</p>` },
    ],
    code: [
      { title: "db.py", lang: "python", src: String.raw`"""One place that talks to Postgres, always as the read-only agent_ro user."""
import datetime
import decimal
import os

import psycopg
from dotenv import load_dotenv

load_dotenv()
MAX_ROWS = 200


def connect() -> psycopg.Connection:
    return psycopg.connect(os.environ["AGENT_DATABASE_URL"], connect_timeout=5)


def _plain(value):
    """Postgres types -> JSON-friendly Python types."""
    if isinstance(value, decimal.Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, (datetime.date, datetime.datetime)):
        return value.isoformat()
    return value


def run_query(sql: str, max_rows: int = MAX_ROWS) -> dict:
    with connect() as conn:
        cur = conn.execute(sql)
        rows = cur.fetchmany(max_rows + 1)  # one extra row tells us whether the result was cut off
        return {"columns": [c.name for c in cur.description],
                "rows": [[_plain(v) for v in row] for row in rows[:max_rows]],
                "truncated": len(rows) > max_rows}` },
      { title: "semantic.yaml", lang: "yaml", src: String.raw`# The semantic layer: what the data MEANS, in the words people use when they ask questions.
tables:
  clients:
    description: One row per credit card client. Money is in New Taiwan dollars (NT$).
    columns:
      full_name: Client's name. Personal data.
      email: Client's email. Personal data.
      credit_limit: Total credit granted (NT$), including family supplementary cards.
      sex: "'male' or 'female'."
      education_code: Join to education_levels.code for the label. Codes 0, 5 and 6 all mean unknown.
      marital_code: Join to marital_statuses.code for the label.
      defaulted: True if the client missed the payment due in October 2005, the month after the last statement.
  statements:
    description: One row per client per month, April to September 2005 (6 rows per client).
    columns:
      month: First day of the statement month, e.g. 2005-09-01 for September.
      repayment_code: Join to repayment_codes.code. 1 or more means that many months late; 0 or less means not late.
      bill_amount: Statement balance (NT$). Negative means the client is in credit.
      paid_amount: Amount paid that month (NT$).
  education_levels: {description: Labels for clients.education_code.}
  marital_statuses: {description: Labels for clients.marital_code.}
  repayment_codes: {description: Labels for statements.repayment_code.}
metrics:
  default rate: "avg(defaulted::int) over clients: a fraction from 0 to 1. Never join statements first, or each client counts 6 times."
  utilization: "bill_amount / credit_limit for one month. Average the per-client ratios; don't divide the totals."
  late client: "A client with repayment_code >= 1 in the month asked about."` },
      { title: "semantic.py", lang: "python", src: String.raw`"""Combines the live schema (types, keys, sample values) with semantic.yaml (meaning) into text for the model."""
import pathlib
from functools import lru_cache

import yaml

from db import connect

LAYER = yaml.safe_load((pathlib.Path(__file__).parent / "semantic.yaml").read_text(encoding="utf-8"))


def list_tables() -> str:
    return "\n".join(f"- {name}: {t['description']}" for name, t in LAYER["tables"].items())


@lru_cache(maxsize=None)
def describe_table(table: str) -> str:
    if table not in LAYER["tables"]:
        raise ValueError(f"Unknown table {table!r}. Tables: {', '.join(LAYER['tables'])}")
    notes = LAYER["tables"][table].get("columns", {})
    with connect() as conn:
        columns = conn.execute(
            "SELECT column_name, data_type FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = %s ORDER BY ordinal_position", (table,)).fetchall()
    lines = [f"{table}: {LAYER['tables'][table]['description']}"]
    lines += [f"  {name} {kind}" + (f"  -- {notes[name]}" if name in notes else "") for name, kind in columns]
    return "\n".join(lines)


def metrics() -> str:
    return "\n".join(f"- {name}: {rule}" for name, rule in LAYER["metrics"].items())


def full_context(tables=None) -> str:
    names = tables or list(LAYER["tables"])
    return "\n\n".join(describe_table(t) for t in names) + f"\n\nBusiness definitions:\n{metrics()}"


if __name__ == "__main__":
    print(full_context())` },
    ],
    leetcode: [
      { name: "121. Best Time to Buy and Sell Stock", url: "https://leetcode.com/problems/best-time-to-buy-and-sell-stock/", level: "Easy", hint: "Track the lowest price so far; at each day the best profit is price − lowest. One pass." },
      { name: "3. Longest Substring Without Repeating Characters", url: "https://leetcode.com/problems/longest-substring-without-repeating-characters/", level: "Medium", hint: "Remember the last index of each character. On a repeat inside the window, jump left to just after it. Never move left backwards." },
    ],
    resources: [
      { t: "Anthropic: Writing effective tools for agents", url: "https://www.anthropic.com/engineering/writing-tools-for-agents" },
      { t: "Tool use overview", url: "https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview" },
      { t: "NeetCode roadmap: Sliding Window", url: "https://neetcode.io/roadmap" },
    ],
    done: "python semantic.py prints every table with meanings and metric definitions; you added one metric of your own; 2 LeetCode problems solved.",
    interview: "\"Two departments get different default rates from the same data. How do you handle it?\" (Find both definitions and who uses them; agree on one owner and one written definition; put it in a shared semantic layer; show the SQL with every answer, so differences are visible.)",
  },

  // ---------------------------------------------------------------- Tue
  "w3-tue": {
    goal: "Turn questions into SQL with tool use, and check every query by parsing it before it reaches the database.",
    objectives: [
      { t: "Read the Learn section: why you parse SQL instead of searching it for bad words.", tip: "~15 minutes." },
      { t: "Add guard.py and test_guard.py, then run pytest -q.", tip: "17 tests and no API key needed. Add two attacks of your own to the BAD list and see whether they get through." },
      { t: "Add agent_v1.py and ask: What is the default rate by education level?", tip: "It's the same loop as Week 1's sql_agent.py, with better tools. Graduate school should be about 19% and high school about 25%." },
      { t: "Ask 5 questions you already answered by hand on Sunday and compare the numbers.", tip: "Keep a list of the wrong ones. They become eval questions next week." },
      { t: "Prove the database layer works by itself: as agent_ro, try DELETE FROM clients.", tip: "Run python -c \"from db import run_query; run_query('DELETE FROM clients')\". Postgres itself should refuse it." },
      { t: "LeetCode: Longest Repeating Character Replacement and Permutation in String." },
    ],
    learn: [
      { h: "Parse, don't pattern-match", html: `<p>Checking that a query "starts with SELECT" feels safe and isn't. In Postgres, <code>WITH x AS (DELETE FROM clients RETURNING *) SELECT * FROM x</code> starts with WITH and deletes everything. Blocking the word "drop" fails the other way: it rejects a harmless query that mentions it in text.</p><p><b>sqlglot</b> parses SQL into a tree. Then you can ask precise questions: is this one statement, is it a query, does a write hide anywhere inside, which tables does it touch? The check is an <b>allowlist</b> of tables, so anything unknown is refused by default.</p>` },
      { h: "Errors are instructions", html: `<p>When the guard rejects a query, its message goes back to the model. "Invalid" teaches it nothing. "Unknown table loans. Use only: clients, statements…" tells it what to do next. Write tool errors the way you'd write a helpful code review comment.</p>` },
      { h: "Two layers, two jobs", html: `<p>The parser gives fast, clear feedback and catches most problems. The read-only database user is what you'd bet your job on. If a reviewer finds a hole in the parser, the database still says no. Test each layer on its own, as you do today.</p>` },
    ],
    code: [
      { title: "guard.py", lang: "python", src: String.raw`"""Checks model-written SQL BEFORE it reaches the database, by parsing it (never with string matching)."""
import sqlglot
from sqlglot import exp

ALLOWED_TABLES = {"clients", "statements", "education_levels", "marital_statuses", "repayment_codes"}
# Anything that changes data, structure or settings, wherever it hides in the query (e.g. inside a CTE).
FORBIDDEN = (exp.Insert, exp.Update, exp.Delete, exp.Merge, exp.Create, exp.Drop, exp.Alter, exp.Command, exp.Into, exp.Lock)
FORBIDDEN_FUNCTION_PREFIXES = ("pg_", "lo_", "dblink", "set_config", "current_setting", "query_to_xml")


class SqlRejected(ValueError):
    """The message goes back to the model, so it says what to do instead."""


def check_sql(sql: str, max_rows: int = 200) -> str:
    """Returns safe SQL with a row limit, or raises SqlRejected."""
    try:
        statements = [s for s in sqlglot.parse(sql, read="postgres") if s is not None]
    except sqlglot.errors.SqlglotError as err:
        raise SqlRejected(f"That isn't valid Postgres SQL: {err}") from err
    if len(statements) != 1:
        raise SqlRejected("Send exactly one statement.")
    tree = statements[0]
    if not isinstance(tree, exp.Query):
        raise SqlRejected("Only SELECT queries are allowed.")
    if tree.find(*FORBIDDEN):
        raise SqlRejected("The query must only read data.")

    cte_names = {cte.alias_or_name.lower() for cte in tree.find_all(exp.CTE)}
    for table in tree.find_all(exp.Table):
        name = table.name.lower()
        if table.db and table.db.lower() != "public":
            raise SqlRejected(f"Schema {table.db} is off limits. Use only: {', '.join(sorted(ALLOWED_TABLES))}.")
        if name not in ALLOWED_TABLES and (table.db or name not in cte_names):
            raise SqlRejected(f"Unknown table {name or table.sql()}. Use only: {', '.join(sorted(ALLOWED_TABLES))}.")
    for func in tree.find_all(exp.Func):
        name = (func.name if isinstance(func, exp.Anonymous) else func.sql_name()).lower()
        if name.startswith(FORBIDDEN_FUNCTION_PREFIXES):
            raise SqlRejected(f"Function {name} is not allowed.")

    # Wrap rather than edit, so the cap holds even if the query has its own LIMIT. One extra row reveals truncation.
    inner = tree.sql(dialect="postgres")
    return f"SELECT * FROM (\n{inner}\n) AS agent_result LIMIT {max_rows + 1}"` },
      { title: "test_guard.py", lang: "python", src: String.raw`"""Run with: pytest -q   (no API key or database needed)"""
import pytest

from guard import SqlRejected, check_sql

GOOD = [
    "SELECT count(*) FROM clients",
    "WITH late AS (SELECT client_id FROM statements WHERE repayment_code >= 1) SELECT count(DISTINCT client_id) FROM late",
    "SELECT age FROM clients UNION SELECT code FROM education_levels",
    "SELECT 'drop table clients' AS harmless_text",
]
BAD = [
    "DROP TABLE clients",
    "SELECT 1; DELETE FROM clients",
    "WITH x AS (DELETE FROM clients RETURNING *) SELECT * FROM x",
    "SELECT * INTO copy_of_clients FROM clients",
    "SELECT * FROM pg_catalog.pg_user",
    "SELECT * FROM pg_shadow",
    "SELECT pg_sleep(60)",
    "SELECT pg_read_file('/etc/passwd')",
    "SELECT set_config('statement_timeout', '0', false)",
    "SELECT * FROM clients FOR UPDATE",
    "COPY clients TO '/tmp/out.csv'",
    "SET statement_timeout = 0",
    "not sql at all",
]


@pytest.mark.parametrize("sql", GOOD)
def test_allowed(sql):
    assert "LIMIT 201" in check_sql(sql)


@pytest.mark.parametrize("sql", BAD)
def test_rejected(sql):
    with pytest.raises(SqlRejected):
        check_sql(sql)` },
      { title: "agent_v1.py", lang: "python", src: String.raw`"""NL -> SQL, first version: the model looks at the schema, writes SQL, and answers from the result."""
import json
import sys

import anthropic
from dotenv import load_dotenv

from db import run_query
from guard import check_sql
from semantic import describe_table, list_tables, metrics

load_dotenv()
client = anthropic.Anthropic()
MODEL = "claude-opus-5-5"


def tool(name: str, description: str, **properties) -> dict:
    return {"name": name, "description": description, "strict": True, "input_schema": {
        "type": "object", "properties": properties, "required": list(properties), "additionalProperties": False}}


TOOLS = [
    tool("describe_table", "Columns, types and meaning of one table. Call it before using a table.",
         table={"type": "string", "description": "Table name"}),
    tool("run_sql", "Run one read-only Postgres SELECT. Returns columns and rows as JSON.",
         sql={"type": "string", "description": "A single SELECT statement"}),
]
SYSTEM = f"""You answer questions about a credit card portfolio by querying Postgres.
Check the tables you need with describe_table, then use run_sql. Base every number in your answer on a query result.
If the data can't answer the question, say so and say what is missing. Keep answers to 1-3 sentences.

Tables:
{list_tables()}

Business definitions:
{metrics()}"""


def run_tool(name: str, args: dict) -> str:
    if name == "describe_table":
        return describe_table(args["table"])
    return json.dumps(run_query(check_sql(args["sql"])))


def ask(question: str, max_steps: int = 8) -> str:
    messages = [{"role": "user", "content": question}]
    for _ in range(max_steps):
        response = client.messages.create(model=MODEL, max_tokens=16000, system=SYSTEM, tools=TOOLS, messages=messages)
        if response.stop_reason != "tool_use":
            return next((b.text for b in response.content if b.type == "text"), "(no answer)")
        messages.append({"role": "assistant", "content": response.content})
        results = []
        for call in (b for b in response.content if b.type == "tool_use"):
            print(f"  -> {call.name}: {call.input}")
            results.append({"type": "tool_result", "tool_use_id": call.id, "content": run_tool(call.name, call.input)})
        messages.append({"role": "user", "content": results})
    return "Stopped: too many steps."


if __name__ == "__main__":
    print(ask(" ".join(sys.argv[1:]) or "What is the default rate by education level?"))` },
    ],
    leetcode: [
      { name: "424. Longest Repeating Character Replacement", url: "https://leetcode.com/problems/longest-repeating-character-replacement/", level: "Medium", hint: "A window is valid while its length minus the count of its most common letter is at most k. Grow right; shrink left when it's invalid." },
      { name: "567. Permutation in String", url: "https://leetcode.com/problems/permutation-in-string/", level: "Medium", hint: "Slide a window the length of s1 over s2 and compare letter counts. Update two counts per step instead of recounting." },
    ],
    resources: [
      { t: "sqlglot on GitHub (parsing and walking the tree)", url: "https://github.com/tobymao/sqlglot" },
      { t: "sqlglot API documentation", url: "https://sqlglot.com/sqlglot.html" },
      { t: "Tool use overview", url: "https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview" },
    ],
    done: "All guard tests pass, including 2 you added; agent_v1.py answers your 5 hand-checked questions (note any it gets wrong); Postgres refused a DELETE from agent_ro; 2 LeetCode problems solved.",
    interview: "\"How do you stop an LLM from running DROP TABLE?\" (Start with a read-only user, because it can't be argued with. Then parse the SQL and allow only single SELECTs on known tables, add a timeout and row limit, and log every query. The prompt is for quality, not security.)",
  },

  // ---------------------------------------------------------------- Wed
  "w3-wed": {
    goal: "Make the agent fix its own mistakes: catch the database error, show it to the model, and retry, with a hard limit of 3 failures.",
    objectives: [
      { t: "Read the Learn section: which errors are worth retrying, and why loops need limits.", tip: "~10 minutes." },
      { t: "Break agent_v1.py on purpose: temporarily delete the repayment_codes line from semantic.yaml, then ask about lateness labels.", tip: "If the query fails, the whole script crashes. That's the gap you're closing today. Put the line back afterwards." },
      { t: "Add agent.py and run it on the same questions.", tip: "It returns a Result with the SQL, the data, every failure, tokens and time. Saturday's UI and next week's evals both use it." },
      { t: "Test the limit: set MAX_FAILURES = 1 for a moment and ask for something that fails at first.", tip: "The agent should stop with a clear message, not loop or crash." },
      { t: "Ask something the data can't answer, such as: What is the default rate in New York?", tip: "The right behaviour is to say the data has no location, not to invent a query that runs." },
      { t: "LeetCode: Minimum Size Subarray Sum and Sliding Window Maximum." },
    ],
    learn: [
      { h: "The self-correction loop", html: `<p>Run the query. If it fails, return the error as a <code>tool_result</code> with <code>is_error: true</code>, and the model usually fixes it on the next try. Postgres errors are unusually helpful: they name the missing column and often hint at the right one. <code>explain_error</code> passes on the message, detail and hint, and drops the Python traceback, which is noise.</p>` },
      { h: "Retry what can be fixed, stop for the rest", html: `<ul><li><b>Worth retrying</b>: wrong column, syntax error, a rejected table, a timeout (with the advice to aggregate earlier).</li><li><b>Not worth retrying</b>: the database is down or the password is wrong. The model can't fix those, so they should fail loudly and alert you.</li></ul><p>Every loop needs a limit. Without one, a confused agent burns money in silence. Here there are two: 3 failed queries, and 12 steps in total.</p>` },
      { h: "What self-correction can't catch", html: `<p>It only sees errors. A query that runs and returns the <em>wrong number</em> passes straight through, like the fan-out trap from Monday. Catching those takes gold answers, which is Week 4's eval set. Say this in interviews: it shows you know the limit of your own design.</p>` },
    ],
    code: [
      { title: "agent.py", lang: "python", src: String.raw`"""NL -> SQL with self-correction: a failed query goes back to the model with the error, up to MAX_FAILURES times."""
import json
import sys
import time
from dataclasses import dataclass, field

import psycopg

from agent_v1 import MODEL, SYSTEM, TOOLS, client
from db import run_query
from guard import SqlRejected, check_sql
from semantic import describe_table

MAX_FAILURES = 3


@dataclass
class Result:
    question: str
    answer: str = ""
    sql: str | None = None      # the last query that worked
    data: dict | None = None    # its columns and rows
    failures: list[dict] = field(default_factory=list)
    input_tokens: int = 0
    output_tokens: int = 0
    seconds: float = 0.0


def explain_error(err: Exception) -> str:
    """The error as the model should see it: the database's message and hint, not a Python traceback."""
    if isinstance(err, psycopg.errors.QueryCanceled):
        return "Query took longer than 5 seconds. Aggregate earlier or filter to fewer rows."
    if isinstance(err, psycopg.Error) and err.diag.message_primary:
        return " ".join(filter(None, [err.diag.message_primary, err.diag.message_detail, err.diag.message_hint]))
    return str(err)


def ask(question: str, model: str = MODEL, system: str = SYSTEM, history: list | None = None, max_steps: int = 12) -> Result:
    result, start = Result(question), time.perf_counter()
    messages = [*(history or []), {"role": "user", "content": question}]
    for _ in range(max_steps):
        response = client.messages.create(model=model, max_tokens=16000, system=system, tools=TOOLS, messages=messages)
        result.input_tokens += response.usage.input_tokens
        result.output_tokens += response.usage.output_tokens
        if response.stop_reason != "tool_use":
            result.answer = next((b.text for b in response.content if b.type == "text"), f"(stopped: {response.stop_reason})")
            break

        messages.append({"role": "assistant", "content": response.content})
        outputs = []
        for call in (b for b in response.content if b.type == "tool_use"):
            output = {"type": "tool_result", "tool_use_id": call.id}
            try:
                if call.name == "describe_table":
                    output["content"] = describe_table(call.input["table"])
                else:
                    data = run_query(check_sql(call.input["sql"]))
                    result.sql, result.data = call.input["sql"], data
                    output["content"] = json.dumps(data)
            except (SqlRejected, psycopg.Error, ValueError) as err:
                message = explain_error(err)
                result.failures.append({"input": call.input, "error": message})
                output |= {"content": f"Error: {message}", "is_error": True}
            outputs.append(output)
        messages.append({"role": "user", "content": outputs})

        if len(result.failures) >= MAX_FAILURES:
            result.answer = f"I couldn't get a working query after {MAX_FAILURES} errors. Last error: {result.failures[-1]['error']}"
            break
    else:
        result.answer = "Stopped: too many steps."
    result.seconds = time.perf_counter() - start
    return result


if __name__ == "__main__":
    r = ask(" ".join(sys.argv[1:]) or "Which education level has the highest default rate?")
    for f in r.failures:
        print(f"failed: {f['input']}\n  {f['error']}")
    print(f"\nSQL: {r.sql}\n\n{r.answer}\n\n{r.seconds:.1f}s, {r.input_tokens} in / {r.output_tokens} out")` },
    ],
    leetcode: [
      { name: "209. Minimum Size Subarray Sum", url: "https://leetcode.com/problems/minimum-size-subarray-sum/", level: "Medium", hint: "Grow right until the sum reaches the target, then shrink from the left while it still does, recording the shortest length." },
      { name: "239. Sliding Window Maximum", url: "https://leetcode.com/problems/sliding-window-maximum/", level: "Hard", hint: "Keep a deque of indexes whose values decrease. Drop smaller values from the back and expired indexes from the front; the front is the maximum." },
    ],
    resources: [
      { t: "Tool use overview (including error results)", url: "https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview" },
      { t: "Postgres: statement_timeout and other client settings", url: "https://www.postgresql.org/docs/current/runtime-config-client.html" },
      { t: "Anthropic: Building effective agents (evaluator-optimizer pattern)", url: "https://www.anthropic.com/engineering/building-effective-agents" },
    ],
    done: "agent.py recovers from a failed query, or stops cleanly after the limit; it says so when the data can't answer; notes.md has one example of a failure it fixed; 2 LeetCode problems solved.",
    interview: "\"Your agent retries failed queries. What could still go wrong?\" (Wrong answers that raise no error, endless loops and cost, retrying outages that can't be fixed. So: limits on steps and failures, alerts for infrastructure errors, and evals with known answers for silent mistakes.)",
  },

  // ---------------------------------------------------------------- Thu
  "w3-thu": {
    goal: "Connect the agent to Apache Superset: turn a query result into a saved chart through the REST API.",
    objectives: [
      { t: "Start Superset with its Docker quickstart and sign in at http://localhost:8088.", tip: "The first start takes several minutes and several GB of memory. The local default login is admin / admin, so never expose this setup to the internet." },
      { t: "Connect Superset to your credit database as agent_ro, and note the database's ID.", tip: "Settings → Database connections. From inside Docker Desktop the host is host.docker.internal, port 5433. The ID comes from GET /api/v1/database/, or open http://localhost:8088/api/v1/database/ while signed in." },
      { t: "Create one chart by hand: default rate by education.", tip: "Doing it once in the UI shows you what the API needs: a dataset, then a chart that points to it." },
      { t: "Add the four SUPERSET_ settings to .env, then run python superset_client.py.", tip: "It prints a link to the new chart. If a call fails, the error includes Superset's own explanation." },
      { t: "Compare your version's API page with the calls in the script.", tip: "The interactive API reference is at http://localhost:8088/swagger/v1. Superset changes between versions, so this is the first place to look if a field is rejected." },
      { t: "LeetCode: Max Consecutive Ones III and Minimum Window Substring." },
    ],
    learn: [
      { h: "Why push charts into an existing tool", html: `<p>Drawing a chart in your own app is easy. Putting it in the BI tool people already use is what makes it stick: it can be shared, refreshed, added to dashboards, and it follows existing permissions. <b>Meeting customers inside their own tools</b> is a large part of forward deployed work.</p>` },
      { h: "How the Superset API fits together", html: `<ol><li><b>Log in</b> to get an access token.</li><li><b>Get a CSRF token</b>, which Superset requires for changes. It belongs to your session, so the script uses one <code>requests.Session</code> to keep the cookie.</li><li><b>Create a dataset</b>. One based on a SQL query is called a <em>virtual dataset</em>.</li><li><b>Create a chart</b> on that dataset. Its settings are a JSON string inside the JSON body, which surprises everyone once.</li></ol>` },
      { h: "Same rules for every path", html: `<p><code>create_chart</code> calls <code>check_sql</code> too. A guardrail that covers one route to the database and not another isn't a guardrail. Connecting Superset as <code>agent_ro</code> means the database permissions apply there as well.</p>` },
    ],
    code: [
      { title: "Start Superset (in a separate folder)", lang: "bash", src: String.raw`git clone --depth=1 https://github.com/apache/superset.git
cd superset
docker compose -f docker-compose-image-tag.yml up` },
      { title: ".env additions", lang: "text", src: String.raw`SUPERSET_URL=http://localhost:8088
SUPERSET_USER=admin
SUPERSET_PASSWORD=admin
SUPERSET_DATABASE_ID=2` },
      { title: "superset_client.py", lang: "python", src: String.raw`"""Creates a Superset chart from a SQL query through its REST API.

Needs SUPERSET_URL, SUPERSET_USER, SUPERSET_PASSWORD and SUPERSET_DATABASE_ID in .env.
"""
import json
import os
import time

import requests
from dotenv import load_dotenv

from guard import check_sql

load_dotenv()


class Superset:
    def __init__(self) -> None:
        self.url = os.environ.get("SUPERSET_URL", "http://localhost:8088").rstrip("/")
        self.http = requests.Session()  # keeps the session cookie that the CSRF token belongs to
        login = self._call("POST", "security/login", json={
            "username": os.environ["SUPERSET_USER"], "password": os.environ["SUPERSET_PASSWORD"],
            "provider": "db", "refresh": True})
        self.http.headers["Authorization"] = f"Bearer {login['access_token']}"
        self.http.headers["X-CSRFToken"] = self._call("GET", "security/csrf_token/")["result"]
        self.http.headers["Referer"] = self.url

    def _call(self, method: str, path: str, **kwargs) -> dict:
        response = self.http.request(method, f"{self.url}/api/v1/{path}", timeout=30, **kwargs)
        if not response.ok:  # Superset explains the problem in the body, so show it
            raise RuntimeError(f"Superset {method} {path}: {response.status_code} {response.text[:300]}")
        return response.json()

    def create_chart(self, title: str, sql: str, x: str, y: str, kind: str = "bar") -> str:
        """Saves the query as a virtual dataset, draws y by x, and returns the chart's URL."""
        check_sql(sql)  # same rules as the agent's own queries
        dataset = self._call("POST", "dataset/", json={
            "database": int(os.environ["SUPERSET_DATABASE_ID"]), "schema": "public",
            "table_name": f"agent_{int(time.time() * 1000)}", "sql": sql.strip().rstrip(";")})
        metric = {"expressionType": "SQL", "sqlExpression": f'SUM("{y}")', "label": y}
        viz = {"bar": "echarts_timeseries_bar", "line": "echarts_timeseries_line"}[kind]
        params = {"viz_type": viz, "x_axis": x, "metrics": [metric], "groupby": [], "row_limit": 200,
                  "x_axis_title": x, "y_axis_title": y, "show_legend": False}
        chart = self._call("POST", "chart/", json={
            "slice_name": title, "viz_type": viz, "datasource_id": dataset["id"], "datasource_type": "table",
            "params": json.dumps(params)})
        return f"{self.url}/explore/?slice_id={chart['id']}"


if __name__ == "__main__":
    print(Superset().create_chart(
        "Default rate by education",
        "SELECT e.label AS education, avg(c.defaulted::int) AS default_rate FROM clients c "
        "JOIN education_levels e ON e.code = c.education_code GROUP BY e.label",
        x="education", y="default_rate"))` },
    ],
    leetcode: [
      { name: "1004. Max Consecutive Ones III", url: "https://leetcode.com/problems/max-consecutive-ones-iii/", level: "Medium", hint: "Find the longest window with at most k zeros. Count zeros as you grow; shrink when there are too many." },
      { name: "76. Minimum Window Substring", url: "https://leetcode.com/problems/minimum-window-substring/", level: "Hard", hint: "Count what you still need. Grow until nothing is missing, then shrink to the smallest valid window. Track one 'missing' number instead of comparing maps." },
    ],
    resources: [
      { t: "Superset: run with Docker Compose", url: "https://superset.apache.org/docs/installation/docker-compose" },
      { t: "Superset REST API", url: "https://superset.apache.org/docs/api" },
      { t: "Superset quickstart", url: "https://superset.apache.org/docs/quickstart" },
    ],
    done: "python superset_client.py prints a link that opens a working chart; Superset connects as agent_ro; 2 LeetCode problems solved.",
    interview: "\"You're integrating with a customer's internal tool and its API docs are out of date. What do you do?\" (Do the task by hand and watch the network calls; read the live API schema; start with the smallest working call; show the tool's own error messages; pin the version and add a smoke test.)",
  },

  // ---------------------------------------------------------------- Fri
  "w3-fri": {
    goal: "Light day: review the week, fix what's broken, and get ready for tomorrow's demo.",
    objectives: [
      { t: "Run pytest -q, then ask the agent 5 questions and fix the most annoying problem you find.", tip: "One fix, not five. Write the rest down as issues." },
      { t: "Reread guard.py and agent.py and delete anything you don't need.", tip: "Can you explain every line out loud? You'll be asked to in interviews." },
      { t: "Write down the 5 best demo questions for tomorrow.", tip: "Pick one simple count, one join, one metric from the semantic layer, one follow-up, and one the agent should refuse." },
      { t: "LeetCode: Contains Duplicate II." },
    ],
    learn: [
      { h: "How to review your own code", html: `<p>Read it as a stranger would. Look for names that lie, errors that are swallowed, and settings that only work on your laptop. Then ask three questions: What happens with no internet? With an empty result? With a 10-million-row result? If you can't answer, try it.</p>` },
    ],
    code: [
      { title: "notes/week3-review.md template", lang: "markdown", src: String.raw`# Week 3 review

## Works
-

## Questions it got wrong (next week's eval questions)
| Question | What it did | What it should do |
|----------|-------------|-------------------|
|          |             |                   |

## Demo questions
1. Simple count:
2. Needs a join:
3. Uses a defined metric:
4. Follow-up to the one before:
5. Should be refused:` },
    ],
    leetcode: [
      { name: "219. Contains Duplicate II", url: "https://leetcode.com/problems/contains-duplicate-ii/", level: "Easy", hint: "Keep a set of the last k values: check, add the new one, then remove the one that fell out of the window." },
    ],
    done: "Tests pass; one problem is fixed and the others are written down; 5 demo questions are ready; 1 LeetCode problem solved.",
    interview: "Two minutes, out loud: explain your NL→SQL agent to someone who doesn't write code. No words like token, schema or API.",
  },

  // ---------------------------------------------------------------- Sat
  "w3-sat": {
    goal: "Build a chat UI and run the full demo: question → SQL → answer → chart in Superset.",
    objectives: [
      { t: "Install Streamlit, add app.py, and run streamlit run app.py.", tip: "pip install streamlit pandas. The page reloads when you save the file." },
      { t: "Run your 5 demo questions, including the follow-up and the one it should refuse.", tip: "Follow-ups work because the last 5 questions and answers are sent along with each new one." },
      { t: "Open the SQL under each answer and check it by eye.", tip: "Showing the SQL is a feature. Analysts trust an answer they can check." },
      { t: "Click Save to Superset on one result and open the chart.", tip: "The button appears only for two-column results, and only when the SUPERSET_ settings are present." },
      { t: "Improve one thing about the experience, such as example questions on the empty page.", tip: "Watch someone else use it for 5 minutes without helping. What they get stuck on is your list." },
      { t: "Push everything, with a short README: what it does, how to run it, one screenshot.", tip: "The full README comes next Friday. Today, aim for someone being able to run it." },
    ],
    learn: [
      { h: "How Streamlit works", html: `<p>Streamlit reruns the whole script from top to bottom on every click or message. That makes it simple, and it explains the two things that confuse everyone: anything you want to keep must go in <code>st.session_state</code>, and expensive work must not sit at the top level. Here the past turns are stored with their data, so a rerun redraws them without calling the model again.</p>` },
      { h: "Design for trust", html: `<ul><li><b>Show your work</b>: the SQL and the rows behind each answer.</li><li><b>Say when data is cut off</b>, instead of quietly showing part of it.</li><li><b>Make "I can't answer that" look normal</b>, not like a crash.</li><li><b>Keep creating things a separate click.</b> Reading is automatic, but saving a chart needs a person. Week 6 builds on this.</li></ul>` },
      { h: "Run a demo like an FDE", html: `<p>Start with the problem, not the architecture: "Risk managers wait two days for this number." Ask one question, get one answer, show the SQL. Then show the refusal, because it proves the guardrails. Keep it under three minutes, and have a recording ready in case the network fails.</p>` },
    ],
    code: [
      { title: "app.py", lang: "python", src: String.raw`"""Chat UI for the SQL agent. Run with: streamlit run app.py"""
import hmac
import os

import pandas as pd
import streamlit as st

from agent import ask

st.set_page_config(page_title="Ask the credit portfolio", page_icon="📊")
st.title("Ask the credit portfolio")
st.caption("Public UCI data: 30,000 credit card clients, Taiwan, April to September 2005. Names and emails are fake.")

# Once this is on the internet (Week 4), a password keeps strangers from spending your API budget.
password = os.getenv("APP_PASSWORD")
if password and not st.session_state.get("signed_in"):
    typed = st.text_input("Password", type="password")
    if typed and hmac.compare_digest(typed.encode(), password.encode()):
        st.session_state.signed_in = True
        st.rerun()
    if typed:
        st.error("Wrong password")
    st.stop()

turns = st.session_state.setdefault("turns", [])


def show(i: int, r) -> None:
    st.markdown(r.answer.replace("$", "\\$"))  # otherwise Streamlit renders $...$ as math
    if not r.data:
        return
    df = pd.DataFrame(r.data["rows"], columns=r.data["columns"])
    numeric = df.select_dtypes("number").columns
    if len(df.columns) == 2 and len(numeric) >= 1 and 1 < len(df) <= 50:
        st.bar_chart(df, x=df.columns[0], y=df.columns[1])
    with st.expander(f"SQL and data ({len(df)} rows{', cut off' if r.data['truncated'] else ''})"):
        st.code(r.sql, language="sql")
        st.dataframe(df, hide_index=True)
    if len(df.columns) == 2 and os.getenv("SUPERSET_USER") and st.button("Save to Superset", key=f"save{i}"):
        from superset_client import Superset
        url = Superset().create_chart(r.question[:100], r.sql, x=df.columns[0], y=df.columns[1])
        st.success(f"[Open the chart in Superset]({url})")


for i, r in enumerate(turns):
    st.chat_message("user").write(r.question)
    with st.chat_message("assistant"):
        show(i, r)

if question := st.chat_input("e.g. What is the default rate by age group?"):
    st.chat_message("user").write(question)
    with st.chat_message("assistant"), st.spinner("Querying..."):
        # Earlier questions and answers give follow-ups like "and for women?" their context.
        history = [m for r in turns[-5:] for m in (
            {"role": "user", "content": r.question}, {"role": "assistant", "content": r.answer})]
        turns.append(ask(question, history=history))
    st.rerun()` },
    ],
    resources: [
      { t: "Streamlit: build a basic LLM chat app", url: "https://docs.streamlit.io/develop/tutorials/chat-and-llm-apps/build-conversational-apps" },
      { t: "Superset REST API", url: "https://superset.apache.org/docs/api" },
    ],
    done: "The chat page answers your 5 demo questions, including a follow-up and a refusal; one answer is saved as a Superset chart; the repo has a README that someone else could follow.",
    interview: "Give the 3-minute demo out loud and time it: problem (20 seconds), live question (60), how it stays safe (60), what's next (20).",
  },
});
