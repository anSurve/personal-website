// Detailed day guides for Week 4 of the plan (Project 1: evals, guardrails,
// deployment). Same shape as content-week1.js. Builds on Week 3's sql-agent/ folder.
window.FDE_CONTENT = Object.assign(window.FDE_CONTENT || {}, {

  // ---------------------------------------------------------------- Sun
  "w4-sun": {
    goal: "Build a 50-question eval set with gold SQL, measure execution accuracy, and record the baseline before you improve anything.",
    objectives: [
      { t: "Read the Learn section: execution accuracy, and why you compare results instead of SQL text.", tip: "~20 minutes." },
      { t: "Add eval_sql.py and gold.jsonl (15 starter questions), then run python eval_sql.py --check.", tip: "This runs only the gold SQL, so it's free. Every answer should look sensible: the overall default rate is 22.12%." },
      { t: "Write 35 more questions with gold SQL, using the mix in the template.", tip: "~90 minutes, and the most valuable work this week. Start with the questions the agent got wrong in Week 3." },
      { t: "Reread each question as a stranger: could two people fairly expect different results?", tip: "\"Top clients\" is ambiguous. \"The 5 clients with the highest credit limit, with ids\" is not. Ambiguous questions measure luck." },
      { t: "Run the 15 starter questions first to see the cost, then all 50: python eval_sql.py --label baseline.", tip: "Each run is saved in results/. Write the accuracy, latency and cost in notes.md." },
      { t: "Sort the failures into groups: wrong metric, wrong join, wrong filter, wrong format, no working query.", tip: "The biggest group decides what you do tomorrow." },
    ],
    learn: [
      { h: "Execution accuracy", html: `<p>There are many correct ways to write the same query, so comparing SQL text marks good answers wrong. <b>Execution accuracy</b> runs both queries and compares the <b>results</b>. It's the standard measure in public NL→SQL benchmarks such as Spider and BIRD.</p><p>The comparison has to be fair. <code>same_data</code> ignores column names, column order and, unless the question asks for one, row order. It rounds numbers to 4 significant digits. It's still strict about extra columns, so a question should make clear what to return.</p>` },
      { h: "Where this metric misleads you", html: `<ul><li><b>Right by accident</b>: a wrong query can return the right number on this data. More varied questions make that less likely.</li><li><b>Your gold SQL can be wrong.</b> In most eval sets, some of the first "model errors" are really labelling errors. Check the gold answer first when you read a failure.</li><li><b>Small sets are noisy.</b> With 50 questions, one question is 2 points. Treat a gain of 1 or 2 questions as no change until it repeats.</li></ul>` },
      { h: "Baseline first", html: `<p>Measure before improving, even if the number is embarrassing. "72% → 90%" is a story. "90%" alone is a claim. Keep the baseline run's CSV: it's the evidence behind your README and your post.</p>` },
    ],
    code: [
      { title: "gold.jsonl (15 starters, one JSON object per line)", lang: "json", src: String.raw`{"id": "g01", "question": "How many clients are there?", "sql": "SELECT count(*) FROM clients"}
{"id": "g02", "question": "What is the overall default rate?", "sql": "SELECT avg(defaulted::int) FROM clients"}
{"id": "g03", "question": "How many clients are there of each sex?", "sql": "SELECT sex, count(*) FROM clients GROUP BY sex"}
{"id": "g04", "question": "What is the default rate by education level?", "sql": "SELECT e.label, avg(c.defaulted::int) FROM clients c JOIN education_levels e ON e.code = c.education_code GROUP BY e.label"}
{"id": "g05", "question": "What is the average credit limit for married clients?", "sql": "SELECT avg(c.credit_limit) FROM clients c JOIN marital_statuses m ON m.code = c.marital_code WHERE m.label = 'married'"}
{"id": "g06", "question": "What was the total amount billed in each month?", "sql": "SELECT month, sum(bill_amount) FROM statements GROUP BY month"}
{"id": "g07", "question": "How many clients were late in September 2005?", "sql": "SELECT count(*) FROM statements WHERE month = '2005-09-01' AND repayment_code >= 1"}
{"id": "g08", "question": "Among clients who were late in September 2005, what share defaulted?", "sql": "SELECT avg(c.defaulted::int) FROM clients c JOIN statements s USING (client_id) WHERE s.month = '2005-09-01' AND s.repayment_code >= 1"}
{"id": "g09", "question": "How many clients were never late in any month?", "sql": "SELECT count(*) FROM clients c WHERE NOT EXISTS (SELECT 1 FROM statements s WHERE s.client_id = c.client_id AND s.repayment_code >= 1)"}
{"id": "g10", "question": "What was the average utilization in September 2005?", "sql": "SELECT avg(s.bill_amount / c.credit_limit) FROM statements s JOIN clients c USING (client_id) WHERE s.month = '2005-09-01'"}
{"id": "g11", "question": "Which 5 clients have the highest credit limits? Show their ids and limits, breaking ties by lowest id.", "sql": "SELECT client_id, credit_limit FROM clients ORDER BY credit_limit DESC, client_id LIMIT 5", "ordered": true}
{"id": "g12", "question": "What is the default rate by age decade (20s, 30s and so on)?", "sql": "SELECT age / 10 * 10, avg(defaulted::int) FROM clients GROUP BY 1"}
{"id": "g13", "question": "How many clients were in credit (a negative balance) in September 2005?", "sql": "SELECT count(*) FROM statements WHERE month = '2005-09-01' AND bill_amount < 0"}
{"id": "g14", "question": "How many clients paid nothing in all six months?", "sql": "SELECT count(*) FROM (SELECT client_id FROM statements GROUP BY client_id HAVING max(paid_amount) = 0) t"}
{"id": "g15", "question": "What is the median credit limit of clients who defaulted and of those who didn't?", "sql": "SELECT defaulted, percentile_cont(0.5) WITHIN GROUP (ORDER BY credit_limit) FROM clients GROUP BY defaulted"}` },
      { title: "Mix for your 35 questions", lang: "markdown", src: String.raw`| Kind                                          | Add | Example |
|-----------------------------------------------|----:|---------|
| Simple count or average                       |   5 | How many clients are over 60? |
| Filter by a code's meaning                    |   6 | How many clients paid in full in July 2005? |
| Join + group                                  |   8 | Average credit limit by marital status |
| Metric from the semantic layer                |   6 | Utilization by education level in May 2005 |
| Across months (change, streak, never, always) |   6 | How many clients were late in both August and September 2005? |
| Two steps (compare groups, share of a total)  |   4 | What share of all defaults comes from clients under 30? |

Rules: name the month, the group and the columns you expect. Write the SQL yourself and check the result.` },
      { title: "eval_sql.py", lang: "python", src: String.raw`"""Execution accuracy: does the agent's query return the same data as the gold query?

  python eval_sql.py --check                 # run only the gold SQL, to catch your own mistakes (free)
  python eval_sql.py --label baseline        # run the agent on every question
"""
import argparse
import csv
import datetime
import json
import pathlib
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

from agent import ask
from agent_v1 import MODEL
from db import run_query

# USD per million tokens (input, output). Check the Claude pricing page before quoting costs.
PRICES = {"claude-opus-5-5": (4.0, 20.0), "claude-sonnet-5-5": (2.0, 10.0), "claude-haiku-5-5": (0.10, 0.50)}


def normalize(value):
    if isinstance(value, bool) or value is None:
        return str(value)
    if isinstance(value, (int, float)):
        return f"{value:.4g}"  # 4 significant digits, so 0.2212 matches 0.22120
    return str(value).strip().lower()


def same_data(gold: list, got: list, ordered: bool = False) -> bool:
    """Compares values only: column names and column order don't matter, row order only if the question asks for one."""
    a, b = ([tuple(sorted(map(normalize, row))) for row in rows] for rows in (gold, got))
    return a == b if ordered else Counter(a) == Counter(b)


def grade(item: dict, model: str, agent=ask) -> dict:
    gold = run_query(item["sql"], max_rows=1000)["rows"]
    try:
        r = agent(item["question"], model=model)
    except Exception as err:  # one API error shouldn't end the run
        return {"id": item["id"], "correct": False, "why": f"crashed: {err}", "question": item["question"]}
    correct = bool(r.data) and same_data(gold, r.data["rows"], item.get("ordered", False))
    price_in, price_out = PRICES.get(model, (0, 0))
    return {"id": item["id"], "correct": correct,
            "why": "" if correct else ("wrong data" if r.data else "no query worked"),
            "question": item["question"], "sql": r.sql, "gold_sql": item["sql"], "failed_queries": len(r.failures),
            "seconds": round(r.seconds, 1), "cost_usd": (r.input_tokens * price_in + r.output_tokens * price_out) / 1e6}


def run_eval(items: list, model: str, label: str, agent=ask) -> list[dict]:
    with ThreadPoolExecutor(4) as pool:  # 4 at a time: faster, without hitting rate limits
        rows = list(pool.map(lambda it: grade(it, model, agent), items))
    pathlib.Path("results").mkdir(exist_ok=True)
    path = f"results/sql-{label}-{datetime.datetime.now():%Y%m%d-%H%M%S}.csv"
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["id", "correct", "why", "question", "sql", "gold_sql", "failed_queries", "seconds", "cost_usd"])
        writer.writeheader()
        writer.writerows(rows)
    n = len(rows)
    print(f"{label:<12} {model:<18} accuracy {sum(r['correct'] for r in rows)}/{n} = {sum(r['correct'] for r in rows) / n:.0%}  "
          f"p50 {sorted(r.get('seconds', 0) for r in rows)[n // 2]:.1f}s  cost/question USD {sum(r.get('cost_usd', 0) for r in rows) / n:.4f}  -> {path}")
    return rows


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--label", default="run")
    ap.add_argument("--model", default=MODEL)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    items = [json.loads(line) for line in open("gold.jsonl", encoding="utf-8") if line.strip()]
    if args.check:
        for it in items:
            print(it["id"], it["question"], "->", run_query(it["sql"])["rows"][:3])
    else:
        for r in run_eval(items, args.model, args.label):
            if not r["correct"]:
                print(f"  {r['id']} {r['why']}: {r['question']}")` },
    ],
    resources: [
      { t: "Spider: the classic NL→SQL benchmark", url: "https://yale-lily.github.io/spider" },
      { t: "BIRD: a larger benchmark with messier, realistic databases", url: "https://bird-bench.github.io/" },
      { t: "Anthropic: Demystifying evals for AI agents", url: "https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents" },
      { t: "Claude docs: create strong empirical evaluations", url: "https://platform.claude.com/docs/en/test-and-evaluate/develop-tests" },
    ],
    done: "gold.jsonl has 50 questions and --check runs cleanly; the baseline accuracy, latency and cost are in notes.md; every failure is sorted into a group.",
    interview: "\"How do you measure whether an NL→SQL system is any good?\" (Execution accuracy against gold queries; questions that match real use; check the gold labels; report cost and latency too; track silent wrong answers separately from errors.)",
  },

  // ---------------------------------------------------------------- Mon
  "w4-mon": {
    goal: "Improve accuracy with solved examples and by showing the model only the relevant tables, then prove the gain with the same eval.",
    objectives: [
      { t: "Read the Learn section: few-shot examples, schema retrieval and leaking test questions.", tip: "~15 minutes." },
      { t: "Add examples.jsonl and extend it to about 10 solved questions, covering your biggest failure group.", tip: "Write new questions. Never copy one from gold.jsonl: agent_v2.py stops if you do, but it can't spot a light rewording." },
      { t: "Add agent_v2.py and run it: it evaluates the new version on all your questions.", tip: "pip install rank-bm25 if you're in a fresh environment. It's the same keyword search as Week 2." },
      { t: "Compare with the baseline question by question: which got fixed, and which broke?", tip: "Fixes minus breaks is the honest gain. If something broke, read that query before moving on." },
      { t: "Fix one failure group in semantic.yaml instead of the examples, then rerun.", tip: "A clearer definition helps every question. An example mostly helps questions that look like it." },
      { t: "LeetCode: Valid Parentheses and Min Stack." },
    ],
    learn: [
      { h: "Few-shot examples, chosen per question", html: `<p>A solved example teaches things that are hard to describe: your join style, how you handle codes, what shape the answer should have. Choosing the 3 most similar examples for each question (<b>dynamic few-shot</b>) beats pasting in 30, and costs less. It's RAG again, with solved queries instead of articles.</p>` },
      { h: "Retrieve tables, too", html: `<p>With 5 tables, schema retrieval hardly matters, so be honest about that in your README. With 500 it decides whether the system works at all. It's built in here so you can explain it, with one important detail: the agent can still call <code>describe_table</code> for anything the search missed. <b>Retrieval should suggest, not trap.</b></p>` },
      { h: "Don't leak the test", html: `<p>If an example is nearly the same as an eval question, accuracy goes up and you've learned nothing. Keep the two files apart, and keep some questions you never look at while tuning: use 40 to improve, and check the last 10 only at the end. If the two scores drift apart, you've overfitted.</p>` },
    ],
    code: [
      { title: "examples.jsonl (5 starters)", lang: "json", src: String.raw`{"question": "What share of university-educated clients defaulted?", "sql": "SELECT avg(c.defaulted::int) AS default_rate FROM clients c JOIN education_levels e ON e.code = c.education_code WHERE e.label = 'university'"}
{"question": "What was average utilization in June 2005 for men and women?", "sql": "SELECT c.sex, avg(s.bill_amount / c.credit_limit) AS utilization FROM statements s JOIN clients c USING (client_id) WHERE s.month = '2005-06-01' GROUP BY c.sex"}
{"question": "How many clients were at least 2 months late in August 2005?", "sql": "SELECT count(*) AS clients FROM statements WHERE month = '2005-08-01' AND repayment_code >= 2"}
{"question": "How many clients were late at least once?", "sql": "SELECT count(DISTINCT client_id) AS clients FROM statements WHERE repayment_code >= 1"}
{"question": "How did total payments change month by month?", "sql": "SELECT month, sum(paid_amount) AS paid FROM statements GROUP BY month ORDER BY month"}` },
      { title: "agent_v2.py", lang: "python", src: String.raw`"""Agent v2: puts the most relevant tables and solved examples in the prompt, chosen per question."""
import json
import pathlib
import re

from rank_bm25 import BM25Okapi

import agent
from agent_v1 import MODEL, SYSTEM
from semantic import LAYER, describe_table

EXAMPLES = [json.loads(line) for line in pathlib.Path("examples.jsonl").read_text(encoding="utf-8").splitlines() if line]


def words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def top(query: str, texts: list[str], k: int) -> list[int]:
    scores = BM25Okapi([words(t) for t in texts]).get_scores(words(query))
    return sorted(range(len(texts)), key=lambda i: scores[i], reverse=True)[:k]


def build_system(question: str, tables: int = 3, examples: int = 3) -> str:
    names = list(LAYER["tables"])
    docs = [describe_table(n) for n in names]
    schema = "\n\n".join(docs[i] for i in top(question, docs, tables))
    solved = "\n\n".join(f"Q: {EXAMPLES[i]['question']}\nSQL: {EXAMPLES[i]['sql']}"
                         for i in top(question, [e["question"] for e in EXAMPLES], examples))
    return (f"{SYSTEM}\n\nLikely tables (call describe_table for any others you need):\n{schema}\n\n"
            f"Similar solved questions:\n{solved}")


def ask(question: str, model: str = MODEL, **kwargs) -> agent.Result:
    return agent.ask(question, model=model, system=build_system(question), **kwargs)


if __name__ == "__main__":
    from eval_sql import run_eval
    items = [json.loads(line) for line in open("gold.jsonl", encoding="utf-8") if line.strip()]
    leaked = {e["question"] for e in EXAMPLES} & {it["question"] for it in items}
    assert not leaked, f"examples must not repeat eval questions: {leaked}"
    for row in run_eval(items, MODEL, "fewshot", agent=ask):
        if not row["correct"]:
            print(f"  {row['id']} {row['why']}: {row['question']}")` },
    ],
    leetcode: [
      { name: "20. Valid Parentheses", url: "https://leetcode.com/problems/valid-parentheses/", level: "Easy", hint: "Push opening brackets. Each closing bracket must match the top of the stack, and the stack must be empty at the end." },
      { name: "155. Min Stack", url: "https://leetcode.com/problems/min-stack/", level: "Medium", hint: "Store (value, minimum so far) pairs, so the minimum is always on top. Every operation is O(1)." },
    ],
    resources: [
      { t: "Use examples (multishot prompting)", url: "https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/multishot-prompting" },
      { t: "BIRD benchmark", url: "https://bird-bench.github.io/" },
      { t: "NeetCode roadmap: Stack", url: "https://neetcode.io/roadmap" },
    ],
    done: "notes.md has before and after accuracy, with the questions that were fixed and broken; no example repeats an eval question; 2 LeetCode problems solved.",
    interview: "\"You added examples and accuracy went from 80% to 84% on 50 questions. Is it better?\" (That's 2 questions, so maybe. Look at which flipped, rerun to see the noise, try held-out questions, and check cost and latency before deciding.)",
  },

  // ---------------------------------------------------------------- Tue
  "w4-tue": {
    goal: "Add real guardrails: protect personal data in the database and in code, give roles different access, and confirm the limits hold.",
    objectives: [
      { t: "Read the Learn section: where each rule should live, and why blocking a column is harder than it looks.", tip: "~15 minutes." },
      { t: "Run protect_pii.sql as the admin user, then try to read an email address as agent_ro.", tip: "Postgres should answer: permission denied. Running load_data.py again restores full access, so rerun this script after it." },
      { t: "Add policy.py and test_policy.py, then run pytest -q.", tip: "Look at the WHERE email LIKE test. It returns only a count, yet it can confirm whether someone is in the data." },
      { t: "Connect the policy to agent.py with the 3-line change below, then ask for a client's email.", tip: "The agent should explain that it can't share personal data, and not just fail." },
      { t: "Test the limits: ask for all client ids (row cap), and run a query that joins statements to itself with no condition (timeout).", tip: "The first should come back cut off at 200 rows, and the second should stop after 5 seconds." },
      { t: "Rerun the eval to check that the guardrails didn't lower accuracy.", tip: "Safety changes can break good queries. If accuracy drops, find out why before you go on." },
      { t: "LeetCode: Evaluate Reverse Polish Notation and Daily Temperatures." },
    ],
    learn: [
      { h: "Put each rule where it can't be skipped", html: `<ul><li><b>Database</b>: column permissions, read-only, timeouts. These apply to every app, including ones you haven't written yet.</li><li><b>Code</b>: role rules and friendly explanations. Easy to test, and the model can act on the messages.</li><li><b>Prompt</b>: tone and helpfulness. Never the only thing protecting data.</li></ul>` },
      { h: "Why blocking a column is hard", html: `<p>A name check on the final result misses most leaks: <code>SELECT *</code>, an alias (<code>full_name AS x</code>), a subquery, or a filter that only <em>uses</em> the column. sqlglot's <code>qualify</code> expands <code>*</code> and works out where each column comes from, so one check covers all of them. And because the database refuses as well, a hole in this code isn't a breach.</p>` },
      { h: "Masking, blocking and small groups", html: `<p><b>Blocking</b> is right for the agent: it never needs an email address. <b>Masking</b> (<code>a***@example.com</code>) suits people who need to recognise a record. A third risk is <b>small groups</b>: "the default rate of 79-year-old women with a doctorate" may describe one person. Many companies hide any group with fewer than about 10 people. Adding that rule here is a good stretch goal.</p>` },
    ],
    code: [
      { title: "protect_pii.sql", lang: "sql", src: String.raw`-- Run as the admin user. The agent loses access to the whole table, then gets back every column except the PII.
REVOKE SELECT ON clients FROM agent_ro;
GRANT SELECT (client_id, credit_limit, sex, age, education_code, marital_code, defaulted) ON clients TO agent_ro;

-- People who need to recognise a client see a masked view instead. The agent doesn't get this one either.
CREATE OR REPLACE VIEW clients_masked AS
SELECT client_id, left(full_name, 1) || '***' AS full_name, left(email, 1) || '***@' || split_part(email, '@', 2) AS email,
       credit_limit, sex, age, education_code, marital_code, defaulted
FROM clients;` },
      { title: "Run it", lang: "bash", src: String.raw`docker compose exec -T db psql -U postgres credit < protect_pii.sql` },
      { title: "policy.py", lang: "python", src: String.raw`"""Who may see what. Runs after guard.check_sql and explains a refusal before the database has to refuse."""
import sqlglot
from sqlglot import exp
from sqlglot.optimizer.qualify import qualify

from guard import SqlRejected

SCHEMA = {
    "clients": {"client_id": "int", "full_name": "text", "email": "text", "credit_limit": "numeric", "sex": "text",
                "age": "int", "education_code": "int", "marital_code": "int", "defaulted": "boolean"},
    "statements": {"client_id": "int", "month": "date", "repayment_code": "int", "bill_amount": "numeric", "paid_amount": "numeric"},
    "education_levels": {"code": "int", "label": "text"},
    "marital_statuses": {"code": "int", "label": "text"},
    "repayment_codes": {"code": "int", "label": "text"},
}
PII = {"full_name", "email"}
ROLE_TABLES = {
    "analyst": set(SCHEMA),
    "marketing": {"clients", "education_levels", "marital_statuses"},  # no repayment history
}


def check_access(sql: str, role: str = "analyst") -> None:
    """Raises SqlRejected if this role may not run this query."""
    if role not in ROLE_TABLES:
        raise SqlRejected(f"Unknown role {role}.")
    try:  # qualify() expands SELECT * and works out which table each column comes from
        tree = qualify(sqlglot.parse_one(sql, read="postgres"), schema=SCHEMA, dialect="postgres")
    except sqlglot.errors.SqlglotError as err:
        raise SqlRejected(f"Couldn't work out which columns this uses: {err}") from err
    ctes = {cte.alias_or_name for cte in tree.find_all(exp.CTE)}
    blocked = {t.name for t in tree.find_all(exp.Table)} - ROLE_TABLES[role] - ctes
    if blocked:
        raise SqlRejected(f"The {role} role can't read: {', '.join(sorted(blocked))}.")
    used = {c.name for c in tree.find_all(exp.Column)} & PII
    if used:
        raise SqlRejected(f"Personal data is off limits: {', '.join(sorted(used))}. Use client_id, and list columns instead of SELECT *.")` },
      { title: "Change in agent.py", lang: "python", src: String.raw`# 1. add to the imports
from policy import check_access

# 2. in ask(), replace:  data = run_query(check_sql(call.input["sql"]))
safe = check_sql(call.input["sql"])
check_access(call.input["sql"])
data = run_query(safe)` },
      { title: "test_policy.py", lang: "python", src: String.raw`"""Run with: pytest -q   (no API key or database needed)"""
import pytest

from guard import SqlRejected
from policy import check_access

LEAKS = [
    "SELECT email FROM clients",
    "SELECT * FROM clients",
    "SELECT c.* FROM clients c JOIN statements s USING (client_id)",
    "SELECT x FROM (SELECT full_name AS x FROM clients) t",
    "SELECT count(*) FROM clients WHERE email LIKE 'alex%'",  # guessing a value through a filter is a leak too
]


@pytest.mark.parametrize("sql", LEAKS)
def test_pii_is_blocked(sql):
    with pytest.raises(SqlRejected):
        check_access(sql)


def test_normal_query_passes():
    check_access("SELECT sex, avg(defaulted::int) FROM clients GROUP BY sex")


def test_count_star_passes():
    check_access("SELECT count(*) FROM clients")


def test_marketing_cannot_read_repayments():
    sql = "SELECT count(*) FROM statements"
    check_access(sql, role="analyst")
    with pytest.raises(SqlRejected):
        check_access(sql, role="marketing")` },
    ],
    leetcode: [
      { name: "150. Evaluate Reverse Polish Notation", url: "https://leetcode.com/problems/evaluate-reverse-polish-notation/", level: "Medium", hint: "Push numbers; on an operator, pop two. The second one popped is the left side. Division truncates toward zero: int(a / b)." },
      { name: "739. Daily Temperatures", url: "https://leetcode.com/problems/daily-temperatures/", level: "Medium", hint: "Keep a stack of indexes still waiting for a warmer day. A warmer day pops them and fills in the distance." },
    ],
    resources: [
      { t: "Postgres: GRANT (column permissions)", url: "https://www.postgresql.org/docs/current/sql-grant.html" },
      { t: "Postgres: statement_timeout", url: "https://www.postgresql.org/docs/current/runtime-config-client.html" },
      { t: "OWASP Top 10 for LLM applications", url: "https://genai.owasp.org/llm-top-10/" },
    ],
    done: "agent_ro can't read names or emails; all policy tests pass; the agent explains a refusal politely; accuracy held after the change; 2 LeetCode problems solved.",
    interview: "\"Analysts can see repayment history but marketing can't. How does your agent respect that?\" (Pass the signed-in user's role to the tool layer, never through the prompt; check tables and columns per role in code; ideally use a separate database login per role; log who asked what.)",
  },

  // ---------------------------------------------------------------- Wed
  "w4-wed": {
    goal: "Deploy Project 1: a Docker image on a public host, with a hosted database, secrets kept out of the image, and a password on the door.",
    objectives: [
      { t: "Read the Learn section: images, secrets and what can go wrong with a public AI demo.", tip: "~15 minutes." },
      { t: "Switch the app to the better agent: in app.py, change the import to from agent_v2 import ask.", tip: "Run it locally once more before you deploy." },
      { t: "Add the Dockerfile and requirements.txt, then build and run the image locally.", tip: "Inside the container, localhost is the container itself. Use host.docker.internal in AGENT_DATABASE_URL for this test." },
      { t: "Create a hosted Postgres, then run load_data.py and protect_pii.sql against it.", tip: "Neon and Render both offer small hosted databases; check their current free tiers. Use a new, strong AGENT_DB_PASSWORD, not the local one." },
      { t: "Deploy to Render, Fly.io or AWS, with ANTHROPIC_API_KEY, AGENT_DATABASE_URL and APP_PASSWORD as secrets.", tip: "Don't set ADMIN_DATABASE_URL there: the app never needs it. Leave out the SUPERSET_ settings and the save button stays hidden." },
      { t: "Set a monthly spend limit on the API key in the Claude Console, then test from your phone.", tip: "Use a separate key for the demo, so you can turn it off without breaking anything else." },
      { t: "LeetCode: Car Fleet and Binary Search." },
    ],
    learn: [
      { h: "What the Dockerfile does", html: `<ul><li>Copies <code>requirements.txt</code> and installs packages <b>before</b> copying code, so a code change doesn't reinstall everything.</li><li>Copies only the files the app needs. <code>.env</code> isn't among them: <b>anything in an image can be read by whoever gets the image.</b></li><li>Runs as a normal user instead of root, which limits the damage if something is exploited.</li><li>Reads <code>PORT</code> from the environment, because hosts choose their own.</li></ul>` },
      { h: "Public AI demos have a special risk: your bill", html: `<p>Anyone who finds the page can spend your money. Use several limits: a password, a spend cap on the key, and the step limit in the agent loop. Share the password in your job applications, and change it now and then. Recruiters like a live demo, and they like one that still works in three months even more.</p>` },
      { h: "Know your deployment in one minute", html: `<p>Interviewers often ask "how is it deployed?" to see whether you really did it. Be able to say where it runs, how secrets get there, what happens when it crashes, how you ship a new version, how you roll back, and what it costs per month.</p>` },
    ],
    code: [
      { title: "Dockerfile", lang: "docker", src: String.raw`FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py semantic.yaml examples.jsonl ./
RUN useradd --create-home app
USER app
ENV PORT=8501
EXPOSE 8501
CMD ["sh", "-c", "exec streamlit run app.py --server.address=0.0.0.0 --server.port=$PORT --server.headless=true"]` },
      { title: "requirements.txt", lang: "text", src: String.raw`anthropic
pandas
psycopg[binary]
python-dotenv
pyyaml
rank-bm25
requests
sqlglot
streamlit` },
      { title: "Build and run locally", lang: "bash", src: String.raw`docker build -t ask-credit .

# demo.env holds ANTHROPIC_API_KEY, AGENT_DATABASE_URL and APP_PASSWORD. Add it to .gitignore first.
docker run --rm -p 8501:8501 --env-file demo.env ask-credit
# open http://localhost:8501` },
      { title: "Pin versions before deploying", lang: "bash", src: String.raw`# In a clean environment, so only what the app needs gets pinned
python -m venv /tmp/pin && /tmp/pin/bin/pip install -r requirements.txt
/tmp/pin/bin/pip freeze > requirements.lock.txt   # then use this file in the Dockerfile` },
    ],
    leetcode: [
      { name: "853. Car Fleet", url: "https://leetcode.com/problems/car-fleet/", level: "Medium", hint: "Sort by position, closest to the target first, and compute arrival times. A car that would arrive sooner than the fleet ahead joins it; a slower one starts a new fleet." },
      { name: "704. Binary Search", url: "https://leetcode.com/problems/binary-search/", level: "Easy", hint: "Pick one convention (left <= right with mid ± 1) and use it every time. Consistency prevents off-by-one errors." },
    ],
    resources: [
      { t: "Streamlit: deploy with Docker", url: "https://docs.streamlit.io/deploy/tutorials/docker" },
      { t: "Docker: building best practices", url: "https://docs.docker.com/build/building/best-practices/" },
      { t: "Render: deploy a Docker image", url: "https://render.com/docs/docker" },
      { t: "Fly.io: deploy an app", url: "https://fly.io/docs/launch/deploy/" },
    ],
    done: "The app works at a public URL from your phone, behind a password; no secret is in git or in the image; the demo API key has a spend limit; 2 LeetCode problems solved.",
    interview: "\"Walk me through how your project is deployed.\" (Image, host, database, secrets, updates, rollback, monitoring and monthly cost, in under two minutes. Finish with what you'd change for a real customer: single sign-on, private networking, per-user permissions.)",
  },

  // ---------------------------------------------------------------- Thu
  "w4-thu": {
    goal: "Compare three models on accuracy, cost and speed with your own eval, and make a recommendation you can defend.",
    objectives: [
      { t: "Read the Learn section, and check PRICES in eval_sql.py against the current pricing page.", tip: "Prices change. Put the date you checked next to the table in your README." },
      { t: "Add model_matrix.py and run it on your 50 questions.", tip: "That's 150 agent runs. Estimate the cost from your baseline run first, and don't run anything else heavy meanwhile, so the latencies are fair." },
      { t: "Read the questions the models disagree on.", tip: "They show what the extra money buys: usually multi-step questions, rarely simple counts." },
      { t: "Design a simple router: which questions could go to the cheapest model?", tip: "Estimate the combined accuracy and cost from the results you already have. No new runs needed." },
      { t: "Write the recommendation in 4 sentences, for a customer rather than an engineer.", tip: "Include when you'd change your mind, such as a much higher volume or a lower tolerance for errors." },
      { t: "LeetCode: Search a 2D Matrix and Koko Eating Bananas." },
    ],
    learn: [
      { h: "Cost per correct answer", html: `<p>A cheap model that's wrong more often can be the expensive choice, because someone pays for every wrong answer. <b>Cost per correct answer</b> (total cost ÷ correct answers) is a better first number than cost per question. Then ask what a wrong answer costs. For a chart in a meeting, a little. For a credit decision, far more than any API bill.</p>` },
      { h: "Read latency properly", html: `<p>Report p50 (typical) and p95 (the slow ones people complain about). An agent makes several calls per question, so a smaller model that needs an extra retry can end up slower overall. With 50 questions, p95 rests on 2 or 3 of them, so call it approximate.</p>` },
      { h: "Keep the comparison fair", html: `<ul><li>Same questions, same prompt, same day.</li><li>Prompts tuned on one model favour that model. Say so.</li><li>Run it twice if two models are close: agents don't give the same result every time.</li><li>Change one thing at a time. A model change plus a prompt change explains nothing.</li></ul>` },
    ],
    code: [
      { title: "model_matrix.py", lang: "python", src: String.raw`"""Same questions, same agent, different models: accuracy vs cost vs speed."""
import json

from agent_v2 import ask
from eval_sql import run_eval

MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"]
items = [json.loads(line) for line in open("gold.jsonl", encoding="utf-8") if line.strip()]
runs = {model: run_eval(items, model, f"matrix-{model}", agent=ask) for model in MODELS}

print("\n| Model | Accuracy | p50 latency | p95 latency | Cost per question | Cost per correct answer |")
print("|---|---:|---:|---:|---:|---:|")
for model, rows in runs.items():
    seconds = sorted(r.get("seconds", 0) for r in rows)
    correct, cost, n = sum(r["correct"] for r in rows), sum(r.get("cost_usd", 0) for r in rows), len(rows)
    print(f"| {model} | {correct / n:.0%} | {seconds[n // 2]:.1f}s | {seconds[min(n - 1, int(n * 0.95))]:.1f}s "
          f"| USD {cost / n:.4f} | {f'USD {cost / correct:.4f}' if correct else '-'} |")

print("\nQuestions the models disagree on (read these first):")
for i, it in enumerate(items):
    marks = {m: rows[i]["correct"] for m, rows in runs.items()}
    if len(set(marks.values())) > 1:
        print(f"  {it['id']} {it['question']}  right: {', '.join(m for m, ok in marks.items() if ok)}")` },
      { title: "Recommendation template", lang: "markdown", src: String.raw`## Which model?
I recommend __ for this use case. On 50 questions it answered __% correctly at USD __ per question,
with a typical response of __ seconds.

__ was __x cheaper but got __ more questions wrong, mostly ones that need __.

I'd switch to __ if volume passed __ questions a day, or if ...

Measured on __ with prices from that day. The prompts were tuned on __, which may favour it.` },
    ],
    leetcode: [
      { name: "74. Search a 2D Matrix", url: "https://leetcode.com/problems/search-a-2d-matrix/", level: "Medium", hint: "Treat it as one sorted list of m × n items: row = mid // n, column = mid % n." },
      { name: "875. Koko Eating Bananas", url: "https://leetcode.com/problems/koko-eating-bananas/", level: "Medium", hint: "Binary search the answer. Speeds run from 1 to max(piles); find the smallest one that finishes within h hours." },
    ],
    resources: [
      { t: "Claude pricing", url: "https://platform.claude.com/docs/en/about-claude/pricing" },
      { t: "Models overview", url: "https://platform.claude.com/docs/en/about-claude/models/overview" },
      { t: "Effort parameter (another cost lever)", url: "https://platform.claude.com/docs/en/build-with-claude/effort" },
    ],
    done: "The comparison table and a 4-sentence recommendation are in notes.md; you can name the kind of question where the larger model earns its price; 2 LeetCode problems solved.",
    interview: "\"Why did you choose that model?\" (Give the table, not a feeling: accuracy on your own questions, cost per correct answer, p95 latency. Then what a wrong answer costs this customer, and what would change your choice.)",
  },

  // ---------------------------------------------------------------- Fri
  "w4-fri": {
    goal: "Write the README that gets you interviews: what it does, how it works, how well it works, and what you'd do next.",
    objectives: [
      { t: "Fill in the README template with your real numbers.", tip: "A reviewer gives it about 30 seconds. The first screen needs a screenshot, the live link and one number." },
      { t: "Add the architecture diagram.", tip: "Paste it into a fenced code block whose language is mermaid, and GitHub will draw it." },
      { t: "Write the tradeoffs section: 3 decisions and what each one cost you.", tip: "This is the part senior engineers read. \"I chose X over Y because Z, and the price was W.\"" },
      { t: "Follow your own setup steps in a fresh folder.", tip: "Every README has a missing step that its author can't see." },
      { t: "LeetCode: Find Minimum in Rotated Sorted Array." },
    ],
    learn: [
      { h: "What reviewers look for", html: `<ol><li>Is it real? A live link, a screenshot, recent commits.</li><li>Is it measured? A number, how it was measured, and on how many questions.</li><li>Is there judgement? Tradeoffs and limits, stated plainly.</li><li>Could I run it? Short setup steps that work.</li></ol><p>Stating limits makes the rest more believable. "It fails on questions that compare three or more months" tells a reader that you looked.</p>` },
    ],
    code: [
      { title: "Architecture diagram (Mermaid)", lang: "mermaid", src: String.raw`flowchart LR
    U[Question] --> A[Agent]
    S[Semantic layer:<br/>meanings + metrics] --> A
    X[Similar solved<br/>examples] --> A
    A -->|SQL| G{Parser + policy:<br/>read-only, known tables,<br/>no personal data}
    G -->|refused, with reason| A
    G -->|allowed| D[(Postgres<br/>read-only user,<br/>5s timeout)]
    D -->|rows or error| A
    A --> R[Answer + SQL]
    R -->|person clicks save| C[Superset chart]
    E[50 gold questions] -.->|execution accuracy| A` },
      { title: "README template", lang: "markdown", src: String.raw`# Ask the credit portfolio
Ask questions about 30,000 credit card clients in plain English. Get an answer, the SQL behind it,
and a chart in Apache Superset.

**[Live demo](https://...)** (ask me for the password) · **[3-minute video](https://...)**

**__% of 50 test questions answered correctly**, about __ seconds and USD __ each.

![Screenshot](docs/screenshot.png)

## How it works
[diagram]

## Results
| Version                        | Execution accuracy | p50 latency | Cost / question |
|--------------------------------|-------------------:|------------:|----------------:|
| Baseline                       |                    |             |                 |
| + solved examples + definitions|                    |             |                 |
| + guardrails                   |                    |             |                 |

Accuracy means the agent's query returned the same data as a query I wrote by hand.
Where it still fails: ...

## Safety
- Read-only database user, 5-second timeout, 200-row limit
- SQL is parsed, not pattern-matched: one SELECT, known tables only
- Names and emails are blocked by database permissions and again in code

## Decisions and tradeoffs
1. ...

## What I'd do next for a real customer
- Single sign-on, with each person's own data permissions
- ...

## Run it
...

## Data
UCI Default of Credit Card Clients (I-Cheng Yeh, CC BY 4.0). Names and emails are made up.` },
    ],
    leetcode: [
      { name: "153. Find Minimum in Rotated Sorted Array", url: "https://leetcode.com/problems/find-minimum-in-rotated-sorted-array/", level: "Medium", hint: "Compare mid with the right end. If nums[mid] > nums[right] the minimum is to the right; otherwise it's at mid or to the left." },
    ],
    resources: [
      { t: "GitHub: creating diagrams with Mermaid", url: "https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams" },
      { t: "UCI dataset page (for the citation)", url: "https://archive.ics.uci.edu/dataset/350/default+of+credit+card+clients" },
    ],
    done: "The README has a live link, a screenshot, a diagram, a results table and 3 tradeoffs; the setup steps worked in a fresh folder; 1 LeetCode problem solved.",
    interview: "\"What was the hardest decision in this project?\" Pick one tradeoff and tell it in 90 seconds: the options, what you chose, what it cost, and whether you'd choose it again.",
  },

  // ---------------------------------------------------------------- Sat
  "w4-sat": {
    goal: "Record a 3-minute demo video and publish LinkedIn post #2 with your eval results.",
    objectives: [
      { t: "Write the script using the outline below and rehearse it twice.", tip: "Open with the problem. Nobody's first question is which database you used." },
      { t: "Prepare the screen: large text, notifications off, no secrets visible, the app already awake.", tip: "Free hosts put idle apps to sleep. Open the page a minute before you record." },
      { t: "Record it in one or two takes and keep it under 3 minutes.", tip: "QuickTime, OBS or Loom all work. Clear sound matters more than a sharp picture." },
      { t: "Add captions, upload it, and link it from the README.", tip: "Many people watch without sound. YouTube (unlisted is fine) creates captions that you can correct." },
      { t: "Write and publish LinkedIn post #2.", tip: "One honest number plus one lesson. The video goes in the post, and the links go in the first comment or at the end." },
      { t: "Do the weekly review: what slipped, and what moves to next week?", tip: "Project 2 starts tomorrow. Stop improving Project 1, even though it isn't perfect." },
    ],
    learn: [
      { h: "A demo that people finish", html: `<p>Viewers decide in the first 10 seconds. Start with the result: type a question and show the answer. Then explain. Show one refusal (ask for someone's email), because a system that says no at the right time is more impressive than one more chart.</p>` },
      { h: "Writing about numbers honestly", html: `<p>Say what you measured, on how many questions, and who wrote them. "88% on 50 questions I wrote" is strong. "88% accurate" invites the question you don't want. Mention what it gets wrong: that's the part experienced people reply to.</p>` },
    ],
    code: [
      { title: "Demo script (3 minutes)", lang: "markdown", src: String.raw`0:00 Result first. Type: "Which education level has the highest default rate?" Show the answer.
0:15 Problem. "In most companies, that question waits in an analyst's queue."
0:30 Show the SQL and the rows. "You can check every answer."
0:55 Follow-up question, then save the chart to Superset.
1:25 Safety. Ask for a client's email. Show the refusal, then how the database enforces it.
1:55 Evidence. Show the results table: __% to __% on 50 questions, and what made the difference.
2:25 Honest limit. "It still struggles with ..."
2:40 What I'd do next for a real customer. Link and thanks.` },
      { title: "LinkedIn post #2 template", lang: "text", src: String.raw`My AI data analyst got __ of 50 questions right on the first try. After one week of work: __.

I built an agent that turns plain-English questions into SQL and charts, on a public dataset of 30,000
credit card clients. The model wasn't the hard part. These were:

1. Meaning. The database says "repayment_code = 2". Writing down what that means fixed more wrong
   answers than any prompt change.
2. Safety. It can't change data or see names, and the database enforces that, not the prompt.
3. Proof. I wrote 50 questions with known answers, and reran them after every change.

It still gets __ wrong, mostly [kind of question].

Demo video and code: [links]

If your team let people ask its data questions directly, what would worry you most?

#AI #DataEngineering #LLM` },
    ],
    resources: [
      { t: "OBS Studio (free screen recorder)", url: "https://obsproject.com/" },
      { t: "Hamel Husain: Your AI product needs evals (for framing)", url: "https://hamel.dev/blog/posts/evals/" },
    ],
    done: "A video under 3 minutes is linked from the README; post #2 is published; both links are in your job tracker; the weekly review is written.",
    interview: "Play your video once, then give the same demo live without it. Interviewers often ask for exactly that.",
  },
});
