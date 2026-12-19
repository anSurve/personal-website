// Detailed day guides for Week 2 of the plan (RAG depth, evals, observability;
// Thanksgiving week). Same shape as content-week1.js:
//   goal, objectives [{ t, tip? }] (ids "<day>-o1"… within o1..o19), learn [{ h, html }],
//   code [{ title, lang, src }], leetcode [{ name, url, level, hint }],
//   resources [{ t, url }], done, interview.
// Everything builds on Week 1's ai-portfolio repo (data/, rag.py, chroma_db/).
// Code samples use the Anthropic Python SDK.
window.FDE_CONTENT = Object.assign(window.FDE_CONTENT || {}, {

  // ---------------------------------------------------------------- Sun
  "w2-sun": {
    goal: "Make retrieval better on purpose: try 5 chunking strategies, add hybrid search (BM25 + vectors) and a reranker, and compare them side by side.",
    objectives: [
      { t: "Read the Learn section: chunking trade-offs, hybrid search with reciprocal rank fusion, and reranking.", tip: "~25 minutes. Then skim Anthropic's \"Contextual retrieval\" post: today's \"medium-title\" strategy is a cheap version of its idea." },
      { t: "Install rank-bm25 and sentence-transformers, and add retrieval.py to the repo.", tip: "The reranker downloads a ~90 MB model the first time it runs. Everything runs locally, so no extra API key is needed." },
      { t: "Run python retrieval.py index and note the chunk count and average size for each strategy.", tip: "It builds one Chroma collection per strategy (wiki-small, wiki-medium…). Embedding them all on a laptop CPU takes a few minutes." },
      { t: "Run python retrieval.py compare on the 5 questions from last Saturday and write down which method finds the right article.", tip: "Start with \"What is the difference between value at risk and expected shortfall?\". Last week vector search missed the Value at risk article; check whether hybrid or rerank finds it." },
      { t: "Find one question where BM25 clearly beats vectors and one where vectors beat BM25, and put both in notes.md.", tip: "Exact terms (\"CVA\", \"Z-score\", \"Basel III\") favour BM25; paraphrases (\"how likely is a borrower to stop paying\") favour vectors. That's the whole case for hybrid search." },
      { t: "Commit retrieval.py with a short \"Retrieval experiments\" section in the README.", tip: "Monday turns these hunches into numbers, so only write what you observed, not conclusions yet." },
    ],
    learn: [
      { h: "Chunking is a trade-off, not a setting", html: `<p>Small chunks are <b>precise</b> (the embedding is about one idea) but lose context: "it was introduced in 2010" means nothing without the paragraph before it. Large chunks keep context but blur several ideas into one vector and use more of the model's context per hit. Overlap stops a key sentence being cut in half.</p><p>Common strategies: fixed size with overlap (Week 1), sentence- or paragraph-aware packing, structure-aware (split on headings), and <b>adding context to each chunk</b> before embedding. The last one is what Anthropic's contextual retrieval does with an LLM-written summary; prefixing the article title is the free version, and it often helps a lot on its own.</p><p>There is no universally best chunk size. You pick it by measuring on <em>your</em> questions, which is exactly what Monday's eval set is for.</p>` },
      { h: "Hybrid search and reciprocal rank fusion", html: `<p><b>BM25</b> is classic keyword search: it scores documents by how often the query's words appear, weighted by how rare each word is across the collection. It's great at exact terms, IDs, acronyms and names, and bad at paraphrases. <b>Vector search</b> is the opposite. Running both and merging the results usually beats either one.</p><p>The scores aren't comparable (BM25 is unbounded, cosine is 0–1), so merge by <b>rank</b> instead. <b>Reciprocal rank fusion (RRF)</b> gives each result <code>1 / (60 + rank)</code> from every list it appears in and sorts by the sum. Something ranked well by both lists rises to the top. No tuning needed, which is why it's the default in most vector databases' hybrid modes.</p>` },
      { h: "Reranking: bi-encoders vs cross-encoders", html: `<p>Embedding models are <b>bi-encoders</b>: they encode the query and each document <em>separately</em>, so documents can be embedded once up front. Fast, but the model never sees query and document together.</p><p>A <b>cross-encoder</b> reads the query and one document together and outputs a relevance score. Much more accurate, much slower, so you only run it on a short list: retrieve the top 20 cheaply, rerank those 20, keep the top 5. That's the standard two-stage pattern. Hosted rerankers (Cohere, Voyage) do the same thing as an API.</p>` },
    ],
    code: [
      { title: "Install", lang: "bash", src: String.raw`pip install rank-bm25 sentence-transformers
pip freeze > requirements.txt` },
      { title: "retrieval.py", lang: "python", src: String.raw`"""Week 2 retrieval: chunking strategies, hybrid search (BM25 + vectors) and reranking.

Usage:
  python retrieval.py index                     # one Chroma collection per chunking strategy
  python retrieval.py compare "your question"   # vector vs hybrid vs hybrid+rerank, side by side
"""
import pathlib
import re
import sys
from functools import lru_cache

import chromadb
from chromadb.utils import embedding_functions
from rank_bm25 import BM25Okapi

from rag import chunk  # Week 1's paragraph packer

DATA = pathlib.Path("data")
CLIENT = chromadb.PersistentClient(path="chroma_db")
EMBED = embedding_functions.DefaultEmbeddingFunction()
DEFAULT_STRATEGY = "medium"  # change this to Monday's winner
METHODS = ("vector", "hybrid", "hybrid_rerank")


def chunk_sentences(text: str, size: int = 800) -> list[str]:
    """Pack whole sentences into ~size-character chunks, repeating the last sentence as overlap."""
    sentences = [s for s in re.split(r"(?<=[.!?])\s+", text.replace("\n", " ")) if s.strip()]
    chunks, current = [], []
    for sentence in sentences:
        if current and sum(len(s) + 1 for s in current) + len(sentence) > size:
            chunks.append(" ".join(current))
            current = current[-1:]
        current.append(sentence)
    if current:
        chunks.append(" ".join(current))
    return chunks


# Each strategy turns (title, text) into a list of chunks.
STRATEGIES = {
    "small": lambda title, text: chunk(text, size=400, overlap=80),
    "medium": lambda title, text: chunk(text, size=800, overlap=150),  # Week 1 baseline
    "large": lambda title, text: chunk(text, size=1600, overlap=300),
    "sentences": lambda title, text: chunk_sentences(text),
    "medium-title": lambda title, text: [f"[{title}] {c}" for c in chunk(text, size=800, overlap=150)],
}


def collection(strategy: str):
    return CLIENT.get_or_create_collection(
        name=f"wiki-{strategy}", embedding_function=EMBED, metadata={"hnsw:space": "cosine"},
    )


def index() -> None:
    for name, split in STRATEGIES.items():
        try:
            CLIENT.delete_collection(f"wiki-{name}")  # rebuild from scratch so no stale chunks remain
        except Exception:
            pass  # first run: nothing to delete
        ids, docs, metas = [], [], []
        for path in sorted(DATA.glob("*.txt")):
            text = path.read_text(encoding="utf-8")
            title = text.split("\n", 1)[0]
            for i, piece in enumerate(split(title, text)):
                ids.append(f"{path.stem}-{i}")
                docs.append(piece)
                metas.append({"source": path.stem, "chunk": i})
        col = collection(name)
        for b in range(0, len(ids), 500):  # Chroma limits batch size
            col.add(ids=ids[b:b + 500], documents=docs[b:b + 500], metadatas=metas[b:b + 500])
        print(f"{name:<13} {len(ids):>5} chunks, avg {sum(map(len, docs)) // len(docs)} chars")


def _hit(id_: str, doc: str, meta: dict) -> dict:
    return {"id": id_, "doc": doc, "source": meta["source"], "chunk": meta["chunk"]}


def vector_search(question: str, strategy: str, k: int) -> list[dict]:
    r = collection(strategy).query(query_texts=[question], n_results=k)
    return [_hit(i, d, m) for i, d, m in zip(r["ids"][0], r["documents"][0], r["metadatas"][0])]


def tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


@lru_cache(maxsize=None)
def _bm25(strategy: str):
    got = collection(strategy).get(include=["documents", "metadatas"])
    hits = [_hit(i, d, m) for i, d, m in zip(got["ids"], got["documents"], got["metadatas"])]
    return BM25Okapi([tokenize(h["doc"]) for h in hits]), hits


def bm25_search(question: str, strategy: str, k: int) -> list[dict]:
    bm25, hits = _bm25(strategy)
    scores = bm25.get_scores(tokenize(question))
    best = sorted(range(len(hits)), key=lambda i: scores[i], reverse=True)[:k]
    return [hits[i] for i in best]


def rrf(*ranked_lists: list[dict], k: int = 60) -> list[dict]:
    """Reciprocal rank fusion: sum 1 / (k + rank) across lists, highest first."""
    scores, by_id = {}, {}
    for hits in ranked_lists:
        for rank, h in enumerate(hits):
            scores[h["id"]] = scores.get(h["id"], 0.0) + 1 / (k + rank + 1)
            by_id[h["id"]] = h
    return [by_id[i] for i in sorted(scores, key=scores.get, reverse=True)]


@lru_cache(maxsize=1)
def _reranker():
    from sentence_transformers import CrossEncoder  # slow import, so only load it when reranking
    return CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2")


def rerank(question: str, hits: list[dict]) -> list[dict]:
    scores = _reranker().predict([(question, h["doc"]) for h in hits])
    return [h for _, h in sorted(zip(scores, hits), key=lambda p: p[0], reverse=True)]


def retrieve(question: str, method: str = "hybrid_rerank", strategy: str = DEFAULT_STRATEGY,
             k: int = 5, pool: int = 20) -> list[dict]:
    if method == "vector":
        return vector_search(question, strategy, k)
    fused = rrf(vector_search(question, strategy, pool), bm25_search(question, strategy, pool))
    if method == "hybrid":
        return fused[:k]
    if method == "hybrid_rerank":
        return rerank(question, fused[:pool])[:k]
    raise ValueError(f"unknown method {method}")


def format_sources(hits: list[dict]) -> str:
    """Numbered <source> blocks for the prompt, same format as Week 1's rag.py."""
    return "\n\n".join(
        f'<source id="{n}" title="{h["source"]}">\n{h["doc"]}\n</source>' for n, h in enumerate(hits, 1)
    )


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    command, *rest = sys.argv[1:] or ["help"]
    if command == "index":
        index()
    elif command == "compare" and rest:
        question = " ".join(rest)
        for strategy in ("medium", "medium-title"):
            for method in METHODS:
                print(f"\n{strategy} / {method}")
                for h in retrieve(question, method=method, strategy=strategy):
                    print(f"  {h['source']:<28} #{h['chunk']:<3} {h['doc'][:70]!r}")
    else:
        print(__doc__)` },
    ],
    resources: [
      { t: "Anthropic: Contextual retrieval", url: "https://www.anthropic.com/news/contextual-retrieval" },
      { t: "rank_bm25 (Python BM25)", url: "https://github.com/dorianbrown/rank_bm25" },
      { t: "Cross-encoder model used here (ms-marco-MiniLM-L-6-v2)", url: "https://huggingface.co/cross-encoder/ms-marco-MiniLM-L-6-v2" },
      { t: "Reciprocal rank fusion paper (Cormack et al., 2009)", url: "https://plg.uwaterloo.ca/~gvcormac/cormacksigir09-rrf.pdf" },
      { t: "Sentence Transformers", url: "https://www.sbert.net/" },
    ],
    done: "retrieval.py is committed; 5 collections are indexed; notes.md records which method found the right article for each of last week's 5 questions, plus one BM25 win and one vector win.",
    interview: "\"Your vector search works on paraphrased questions but misses exact product codes. What do you change?\" (Hybrid search: BM25 + vectors merged with RRF, then a cross-encoder reranker on the top 20; measure recall@k before and after.)",
  },

  // ---------------------------------------------------------------- Mon
  "w2-mon": {
    goal: "Build a 30-question eval set and measure retrieval with recall@k and MRR, so every change from now on is a number, not a feeling.",
    objectives: [
      { t: "Read the Learn section: what an eval set is, recall@k, MRR, and why you review generated questions by hand.", tip: "~20 minutes. Hamel Husain's \"Your AI product needs evals\" (link below) is the best single read on why this matters." },
      { t: "Run make_evalset.py to draft 25 answerable questions plus 5 unanswerable ones into evalset.draft.jsonl.", tip: "One question per article plus 5 random extras, generated by Claude from real chunks. It costs a few cents." },
      { t: "Review every draft by hand, fix or replace bad ones, and save the result as evalset.jsonl.", tip: "Delete questions that say \"the passage\", are trivially keyword-matched, or have wrong answers. If another article also answers a question, add it to sources. This review is the most valuable 30 minutes of the day." },
      { t: "Run eval_retrieval.py and read the table: recall@1, recall@5 and MRR for every strategy × method.", tip: "15 configurations × 25 questions. The reranked runs are slower because the cross-encoder runs on CPU." },
      { t: "Set DEFAULT_STRATEGY in retrieval.py to the winner and write 3 lines in notes.md on what surprised you.", tip: "If two configs are within one question of each other, that's noise. Pick the simpler one." },
      { t: "LeetCode: Valid Palindrome and Two Sum II." },
    ],
    learn: [
      { h: "What an eval set is (and isn't)", html: `<p>An eval set is a fixed list of inputs with known good outputs that you run after every change. It turns \"I think reranking helped\" into \"recall@5 went from 0.72 to 0.88\". Interviewers for AI roles ask about evals more than almost anything else, because it's what separates a demo from a system.</p><ul><li><b>Small and real beats big and synthetic.</b> 30 carefully reviewed questions are enough to catch big regressions. Grow it with real user questions and every bug you find.</li><li><b>Include questions it should refuse.</b> Unanswerable questions test whether the system says \"I don't know\" instead of inventing an answer.</li><li><b>LLM-drafted, human-reviewed.</b> Letting a model draft questions from chunks is fast, but drafts are often too easy (they copy the chunk's words) or vague. You are the quality filter.</li><li><b>Never tune on what you test on</b> if you can avoid it. With 30 questions that's hard; at least don't edit prompts to fix one specific eval question.</li></ul>` },
      { h: "Retrieval metrics", html: `<p>Measure retrieval separately from generation: if the right text isn't retrieved, no prompt can fix the answer.</p><ul><li><b>recall@k</b>: the share of questions where at least one correct source is in the top k results. recall@5 is the headline number for a RAG system that passes 5 chunks to the model.</li><li><b>MRR</b> (mean reciprocal rank): the average of 1 / rank of the first correct result (0 if missing). It rewards putting the right result first, not just somewhere in the top k.</li><li><b>Precision@k</b> (how many of the k are relevant) matters less here, because the model can ignore irrelevant chunks, although too many add cost and confuse it.</li></ul><p>Labels here are at the <b>article</b> level, not the chunk level, because chunk ids change with every chunking strategy. Article-level labels let you compare strategies fairly.</p>` },
    ],
    code: [
      { title: "make_evalset.py", lang: "python", src: String.raw`"""Drafts eval questions from random chunks. Review every line by hand before using it."""
import json
import pathlib
import random

import anthropic
from dotenv import load_dotenv
from pydantic import BaseModel, Field

from retrieval import collection

load_dotenv()
client = anthropic.Anthropic()


class Draft(BaseModel):
    question: str = Field(description="A question a credit-risk analyst might ask, answerable from the passage alone")
    answer: str = Field(description="A 1-2 sentence reference answer taken from the passage")


PROMPT = """<passage source="{source}">
{doc}
</passage>

Write one question that this passage answers, and its answer. Rules:
- It must make sense on its own: never mention "the passage", "this article" or "the text".
- Ask about a specific fact, definition or relationship, the way a real user would phrase it.
- Don't copy long phrases from the passage, so keyword matching alone can't find it."""

UNANSWERABLE = [
    "What was Citi's net income last quarter?",
    "Which credit bureau does Lending Club use for its approvals?",
    "What is the current federal funds rate?",
    "How many employees does Moody's have in New York?",
    "What did the Basel Committee announce last week?",
]

got = collection("medium").get(include=["documents", "metadatas"])
pool = [(d, m) for d, m in zip(got["documents"], got["metadatas"]) if len(d) > 300]
by_source = {}
for doc, meta in pool:
    by_source.setdefault(meta["source"], []).append(doc)

random.seed(7)
picks = [(source, random.choice(docs)) for source, docs in sorted(by_source.items())]  # one per article
picks += [(meta["source"], doc) for doc, meta in random.sample(pool, 5)]  # plus 5 random extras

items = []
for n, (source, doc) in enumerate(picks, 1):
    response = client.messages.parse(
        model="claude-opus-5-5",
        max_tokens=16000,
        messages=[{"role": "user", "content": PROMPT.format(source=source, doc=doc)}],
        output_format=Draft,
    )
    draft = response.parsed_output
    items.append({"id": f"q{n:02d}", "question": draft.question, "answer": draft.answer, "sources": [source]})
    print(f"q{n:02d} [{source}] {draft.question}")

for question in UNANSWERABLE:
    items.append({"id": f"q{len(items) + 1:02d}", "question": question,
                  "answer": "I don't know based on these sources.", "sources": []})

pathlib.Path("evalset.draft.jsonl").write_text(
    "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in items), encoding="utf-8")
print(f"\nwrote {len(items)} drafts. Review them, then save as evalset.jsonl")` },
      { title: "evalset.jsonl (format, one JSON object per line)", lang: "text", src: String.raw`{"id": "q01", "question": "What does a CDS buyer pay the seller in return for protection?", "answer": "A series of periodic payments (the spread) until maturity or a credit event.", "sources": ["credit-default-swap"]}
{"id": "q26", "question": "What was Citi's net income last quarter?", "answer": "I don't know based on these sources.", "sources": []}` },
      { title: "eval_retrieval.py", lang: "python", src: String.raw`"""Scores every chunking strategy x retrieval method on the eval set: recall@1, recall@5, MRR."""
import csv
import datetime
import json
import pathlib

from retrieval import METHODS, STRATEGIES, retrieve

items = [json.loads(line) for line in open("evalset.jsonl", encoding="utf-8") if line.strip()]
items = [it for it in items if it["sources"]]  # unanswerable questions have nothing to retrieve


def score(strategy: str, method: str, k: int = 5) -> dict:
    hit1 = hitk = rr = 0.0
    misses = []
    for it in items:
        got = [h["source"] for h in retrieve(it["question"], method=method, strategy=strategy, k=k)]
        rank = next((i for i, s in enumerate(got) if s in it["sources"]), None)
        if rank is None:
            misses.append(it["id"])
            continue
        hit1 += rank == 0
        hitk += 1
        rr += 1 / (rank + 1)
    n = len(items)
    return {"recall@1": hit1 / n, f"recall@{k}": hitk / n, "mrr": rr / n, "misses": " ".join(misses)}


rows = []
print(f"{'strategy':<13} {'method':<14} {'R@1':>5} {'R@5':>5} {'MRR':>5}  misses")
for strategy in STRATEGIES:
    for method in METHODS:
        s = score(strategy, method)
        rows.append({"strategy": strategy, "method": method, **s})
        print(f"{strategy:<13} {method:<14} {s['recall@1']:>5.2f} {s['recall@5']:>5.2f} {s['mrr']:>5.2f}  {s['misses']}")

out = pathlib.Path("results")
out.mkdir(exist_ok=True)
stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
with open(out / f"retrieval-{stamp}.csv", "w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
print(f"\nsaved results/retrieval-{stamp}.csv")` },
    ],
    leetcode: [
      { name: "125. Valid Palindrome", url: "https://leetcode.com/problems/valid-palindrome/", level: "Easy", hint: "Two pointers from both ends; skip characters that aren't alphanumeric and compare lowercase. O(1) extra space." },
      { name: "167. Two Sum II - Input Array Is Sorted", url: "https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/", level: "Medium", hint: "Left and right pointers: if the sum is too small move left up, too big move right down. Sorted input is what makes this work." },
    ],
    resources: [
      { t: "Hamel Husain: Your AI product needs evals", url: "https://hamel.dev/blog/posts/evals/" },
      { t: "Claude docs: create strong empirical evaluations", url: "https://platform.claude.com/docs/en/test-and-evaluate/develop-tests" },
      { t: "Structured outputs (used to draft questions)", url: "https://platform.claude.com/docs/en/build-with-claude/structured-outputs" },
      { t: "NeetCode roadmap: Two Pointers", url: "https://neetcode.io/roadmap" },
    ],
    done: "evalset.jsonl has 30 reviewed questions (25 answerable, 5 not); results/retrieval-*.csv has 15 rows; DEFAULT_STRATEGY is set to the winner; 2 LeetCode problems solved.",
    interview: "\"How would you know whether a change to your RAG system made it better?\" (A fixed, reviewed eval set; retrieval metrics like recall@k and MRR measured separately from answer quality; compare runs, watch for noise on small sets.)",
  },

  // ---------------------------------------------------------------- Tue
  "w2-tue": {
    goal: "Grade every answer automatically with an LLM judge (faithful? cited correctly? correct? abstained when it should?), save scores to CSV, and check the judge against your own labels.",
    objectives: [
      { t: "Read the Learn section: what LLM-as-judge is good and bad at, and why binary checks beat 1–10 scores.", tip: "Eugene Yan's write-up on LLM evaluators (link below) is a thorough companion read." },
      { t: "Add eval_answers.py and run it with your best retriever.", tip: "Each question makes 2 calls: one to answer, one to judge. Results land in results/answers-<timestamp>.csv." },
      { t: "Run a baseline too: python eval_answers.py --method vector --strategy medium.", tip: "Now you have before/after numbers for the whole of Sunday's work, measured on answers, not just retrieval." },
      { t: "Run compare_runs.py and copy the table into notes.md.", tip: "Watch abstention on unanswerable questions: a system that answers everything confidently fails there." },
      { t: "Calibrate the judge: open one CSV, fill the human_label column (pass/fail) for 10 rows, then run agreement.py.", tip: "Below ~80% agreement, read the disagreements and tighten the judge prompt. A judge you haven't checked is just another model guessing." },
      { t: "LeetCode: 3Sum and Container With Most Water." },
    ],
    learn: [
      { h: "LLM-as-judge", html: `<p>Retrieval metrics only need labels; answer quality needs judgement. An <b>LLM judge</b> reads the question, the sources, a reference answer and the system's answer, and grades it against a rubric. It scales to thousands of answers and catches things string matching never will.</p><p>What makes judges reliable:</p><ul><li><b>Narrow, binary questions.</b> \"Is every claim supported by the sources: yes/no\" is far more consistent than \"rate quality 1–10\". Ask several small questions instead of one big one.</li><li><b>Reasoning first, verdict after</b>, so the verdict follows from a check of each claim.</li><li><b>Give it the evidence.</b> Faithfulness is judged against the sources, not the judge's own knowledge.</li><li><b>Calibrate against humans.</b> Label 10–20 answers yourself and measure agreement before trusting the numbers.</li><li><b>Know the biases</b>: judges favour longer answers, the first option in a comparison, and sometimes their own model family's style.</li></ul>` },
      { h: "Faithfulness vs correctness", html: `<p>They are different failures with different fixes:</p><ul><li><b>Faithful but wrong</b>: the answer matches the sources, but the sources were the wrong ones. Fix retrieval.</li><li><b>Correct but unfaithful</b>: right answer from the model's own knowledge, not the sources. Risky: in an enterprise setting, the model's training data isn't the customer's policy. Fix the prompt.</li><li><b>Abstention</b>: for unanswerable questions, \"I don't know\" is the correct answer. Track it separately; it's what keeps a RAG system trustworthy.</li></ul><p>Frameworks such as Ragas and DeepEval package these metrics. Writing them yourself once means you can explain exactly what the numbers mean in an interview.</p>` },
    ],
    code: [
      { title: "eval_answers.py", lang: "python", src: String.raw`"""Runs the eval set through the RAG pipeline and grades each answer with an LLM judge.

  python eval_answers.py                                    # default retriever + model
  python eval_answers.py --method vector --strategy medium  # baseline for comparison
  python eval_answers.py --model claude-haiku-5-5           # Friday: small vs large models
"""
import argparse
import csv
import datetime
import json
import pathlib
import time

import anthropic
from dotenv import load_dotenv
from pydantic import BaseModel, Field

from rag import SYSTEM as RAG_SYSTEM
from retrieval import DEFAULT_STRATEGY, format_sources, retrieve

load_dotenv()
client = anthropic.Anthropic()
JUDGE_MODEL = "claude-opus-5-5"


class Verdict(BaseModel):
    reasoning: str = Field(description="Briefly check each claim in the answer against the sources")
    unsupported_claims: list[str] = Field(description="Claims not supported by the sources; empty if none")
    faithful: bool = Field(description="True if every claim in the answer is supported by the sources")
    citations_correct: bool = Field(description="True if every [n] points to a source that supports its claim")
    abstained: bool = Field(description="True if the answer says it doesn't know")
    correct: bool = Field(description="True if the answer agrees with the reference answer")


JUDGE_SYSTEM = """You grade answers from a retrieval-augmented assistant.
You get the sources it was given, the question, a reference answer and the assistant's answer.
Judge faithfulness only against the sources, never your own knowledge. Be strict: a number, name or date
that isn't in the sources is an unsupported claim.
If the reference answer is "I don't know based on these sources.", the answer is correct only if it abstains."""


def answer(question: str, hits: list[dict], model: str):
    start = time.perf_counter()
    response = client.messages.create(
        model=model, max_tokens=16000, system=RAG_SYSTEM,
        messages=[{"role": "user", "content": f"<sources>\n{format_sources(hits)}\n</sources>\n\nQuestion: {question}"}],
    )
    text = next((b.text for b in response.content if b.type == "text"), "")
    return text, response.usage, time.perf_counter() - start


def judge(question: str, reference: str, hits: list[dict], reply: str) -> Verdict:
    response = client.messages.parse(
        model=JUDGE_MODEL, max_tokens=16000, system=JUDGE_SYSTEM,
        messages=[{"role": "user", "content": (
            f"<sources>\n{format_sources(hits)}\n</sources>\n\n<question>{question}</question>\n"
            f"<reference_answer>{reference}</reference_answer>\n\n<answer>\n{reply}\n</answer>"
        )}],
        output_format=Verdict,
    )
    return response.parsed_output


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="claude-opus-5-5")
    ap.add_argument("--method", default="hybrid_rerank")
    ap.add_argument("--strategy", default=DEFAULT_STRATEGY)
    ap.add_argument("--limit", type=int, default=None, help="only the first N questions (for quick tests)")
    args = ap.parse_args()

    items = [json.loads(line) for line in open("evalset.jsonl", encoding="utf-8") if line.strip()][:args.limit]
    run_id = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    pathlib.Path("results").mkdir(exist_ok=True)
    path = pathlib.Path("results") / f"answers-{run_id}.csv"
    fields = ["run_id", "model", "strategy", "method", "id", "question", "answerable", "abstained", "faithful",
              "citations_correct", "correct", "unsupported_claims", "input_tokens", "output_tokens", "latency_s",
              "answer", "judge_reasoning", "human_label"]

    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        for it in items:
            hits = retrieve(it["question"], method=args.method, strategy=args.strategy)
            reply, usage, latency = answer(it["question"], hits, args.model)
            v = judge(it["question"], it["answer"], hits, reply)
            writer.writerow({
                "run_id": run_id, "model": args.model, "strategy": args.strategy, "method": args.method,
                "id": it["id"], "question": it["question"], "answerable": bool(it["sources"]),
                "abstained": v.abstained, "faithful": v.faithful, "citations_correct": v.citations_correct,
                "correct": v.correct, "unsupported_claims": "; ".join(v.unsupported_claims),
                "input_tokens": usage.input_tokens, "output_tokens": usage.output_tokens,
                "latency_s": round(latency, 2), "answer": reply, "judge_reasoning": v.reasoning, "human_label": "",
            })
            print(f"{it['id']}: correct={v.correct} faithful={v.faithful} abstained={v.abstained} ({latency:.1f}s)")
    print(f"\nsaved {path}. Run compare_runs.py to compare it with earlier runs")` },
      { title: "compare_runs.py", lang: "python", src: String.raw`"""One line per eval run, so changes can be compared side by side."""
import csv
import pathlib

try:
    from tracing import PRICES  # added on Wednesday; cost column stays empty until then
except ImportError:
    PRICES = {}


def rate(rows: list[dict], key: str) -> str:
    return f"{sum(r[key] == 'True' for r in rows) / len(rows):.0%}" if rows else "-"


print(f"{'run':<16} {'model':<18} {'retriever':<26} {'correct':>7} {'faithful':>8} {'cites':>6} {'abstain':>7} {'p50 s':>6} {'cost/q':>8}")
for path in sorted(pathlib.Path("results").glob("answers-*.csv")):
    rows = list(csv.DictReader(open(path, encoding="utf-8")))
    if not rows:
        continue
    answerable = [r for r in rows if r["answerable"] == "True"]
    unanswerable = [r for r in rows if r["answerable"] == "False"]
    first = rows[0]
    latencies = sorted(float(r["latency_s"]) for r in rows)
    price_in, price_out = PRICES.get(first["model"], (0.0, 0.0))
    cost = sum(int(r["input_tokens"]) * price_in + int(r["output_tokens"]) * price_out for r in rows) / 1e6 / len(rows)
    print(f"{first['run_id']:<16} {first['model']:<18} {first['strategy'] + '/' + first['method']:<26} "
          f"{rate(answerable, 'correct'):>7} {rate(answerable, 'faithful'):>8} {rate(answerable, 'citations_correct'):>6} "
          f"{rate(unanswerable, 'abstained'):>7} {latencies[len(latencies) // 2]:>6.1f} {cost:>8.4f}")` },
      { title: "agreement.py", lang: "python", src: String.raw`"""How often does the judge agree with you? Fill human_label (pass/fail) in a results CSV first.

  python agreement.py results/answers-20261124-193000.csv
"""
import csv
import sys

rows = [r for r in csv.DictReader(open(sys.argv[1], encoding="utf-8")) if r["human_label"].strip()]
if not rows:
    sys.exit("No rows have a human_label yet. Fill in pass/fail for ~10 rows first.")


def judge_pass(r: dict) -> bool:
    if r["answerable"] == "False":
        return r["abstained"] == "True"
    return r["correct"] == "True" and r["faithful"] == "True"


agree = [judge_pass(r) == (r["human_label"].strip().lower() == "pass") for r in rows]
print(f"agreement: {sum(agree)}/{len(rows)} = {sum(agree) / len(rows):.0%}")
for r, ok in zip(rows, agree):
    if not ok:
        print(f"\n{r['id']}: you said {r['human_label']}, judge said {'pass' if judge_pass(r) else 'fail'}")
        print(f"  Q: {r['question']}\n  judge: {r['judge_reasoning'][:300]}")` },
    ],
    leetcode: [
      { name: "15. 3Sum", url: "https://leetcode.com/problems/3sum/", level: "Medium", hint: "Sort, fix one number, then run Two Sum II with two pointers on the rest. Skip equal neighbours to avoid duplicate triplets. O(n²)." },
      { name: "11. Container With Most Water", url: "https://leetcode.com/problems/container-with-most-water/", level: "Medium", hint: "Start with the widest container; always move the pointer at the shorter line, because moving the taller one can never help." },
    ],
    resources: [
      { t: "Eugene Yan: Evaluating the effectiveness of LLM evaluators", url: "https://eugeneyan.com/writing/llm-evaluators/" },
      { t: "Claude docs: create strong empirical evaluations (grading with LLMs)", url: "https://platform.claude.com/docs/en/test-and-evaluate/develop-tests" },
      { t: "Ragas metrics (faithfulness, context recall…)", url: "https://docs.ragas.io/" },
      { t: "Structured outputs", url: "https://platform.claude.com/docs/en/build-with-claude/structured-outputs" },
    ],
    done: "At least 2 runs (baseline + best) are in results/; compare_runs.py output is in notes.md; judge agreement on 10 hand-labelled rows is recorded; 2 LeetCode problems solved.",
    interview: "\"You use an LLM to grade your LLM. Why should anyone trust those numbers?\" (Narrow binary rubrics, evidence in the prompt, reasoning before verdict, calibrated against human labels, spot-check disagreements, track agreement over time.)",
  },

  // ---------------------------------------------------------------- Wed
  "w2-wed": {
    goal: "See inside every request: add OpenTelemetry tracing to the RAG pipeline, log latency, tokens and cost per call, and report p50/p95 numbers.",
    objectives: [
      { t: "Read the Learn section: traces, spans and attributes, and what to log for an LLM call.", tip: "Observability is how you answer \"why was this slow / expensive / wrong?\" in production, and it's a standard FDE interview topic." },
      { t: "Install the OpenTelemetry SDK, add tracing.py, and fill in PRICES from the Claude pricing page.", tip: "Prices are per million tokens. Until you fill them in, cost shows as 0 and the script warns you." },
      { t: "Run python traced_rag.py \"What is loss given default?\" with TRACE_CONSOLE=1 and read the 3 spans it prints.", tip: "rag.ask is the parent; rag.retrieve and llm.generate are children with the same trace_id. Which one takes longer?" },
      { t: "Run python traced_rag.py --eval to trace all 30 questions, then run report.py.", tip: "Write the p50/p95 latency per span and the average cost per question into notes.md." },
      { t: "Force an error (set MODEL to a name that doesn't exist), run once, and find the error in the log.", tip: "Error spans with the exception attached are what you search for first in an incident." },
      { t: "Optional: send traces to Langfuse (free cloud tier) by setting the OTLP endpoint, and look at one trace in its UI.", tip: "Langfuse accepts OpenTelemetry directly; their docs list the endpoint and auth header. Jaeger in Docker works too." },
      { t: "LeetCode: Remove Duplicates from Sorted Array and Trapping Rain Water." },
    ],
    learn: [
      { h: "Traces, spans, attributes", html: `<p>A <b>trace</b> is one request's whole journey. It's made of <b>spans</b>: timed operations (retrieve, rerank, LLM call, tool call) nested in a tree. Each span carries <b>attributes</b> (model, token counts, number of hits) and a status (ok or error with the exception).</p><p><b>OpenTelemetry</b> (OTel) is the vendor-neutral standard for this. You instrument once and send spans anywhere: the console, a JSON file, Jaeger, Datadog, or LLM-specific tools like Langfuse, LangSmith and Arize Phoenix. OTel even has <b>GenAI semantic conventions</b>, standard attribute names such as <code>gen_ai.request.model</code> and <code>gen_ai.usage.input_tokens</code>, so dashboards understand LLM spans.</p>` },
      { h: "What to record for every LLM call", html: `<ul><li><b>Latency</b>, and for streaming, time to first token.</li><li><b>Tokens in / out</b>, including cache reads and writes (Friday), and <b>cost</b> computed from them.</li><li><b>Model</b>, prompt version and stop reason (<code>max_tokens</code> means the answer was cut off).</li><li><b>Errors</b>: rate limits (429), overloads (529), timeouts, with retry counts.</li><li>For RAG: which sources were retrieved, so a bad answer can be traced back to bad retrieval.</li></ul><p>Report <b>p50 and p95</b>, not averages: one 40-second request hides in an average but users remember it. And be careful logging full prompts and answers: in enterprise and healthcare settings they may contain PII, so redact or sample.</p>` },
      { h: "Where the numbers usually land", html: `<p>In a RAG pipeline the LLM call almost always dominates latency and cost; local vector search takes milliseconds and a CPU reranker tens to hundreds of milliseconds. Output tokens are slower and pricier than input tokens, so long answers and heavy reasoning cost more than long prompts. Your report will tell you whether that holds for your system, which is the point: measure, then optimise (Friday).</p>` },
    ],
    code: [
      { title: "Install", lang: "bash", src: String.raw`pip install opentelemetry-sdk opentelemetry-exporter-otlp-proto-http
pip freeze > requirements.txt` },
      { title: "tracing.py", lang: "python", src: String.raw`"""OpenTelemetry tracing for the mini-RAG, plus a JSONL log of every span (latency, tokens, cost).

Exporters: spans always go to logs/spans.jsonl. Set TRACE_CONSOLE=1 to also print them,
or OTEL_EXPORTER_OTLP_ENDPOINT (and OTEL_EXPORTER_OTLP_HEADERS) to send them to Langfuse, Jaeger, etc.
"""
import json
import os
import pathlib
import time

import anthropic
from dotenv import load_dotenv
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import SpanProcessor, TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor, ConsoleSpanExporter
from opentelemetry.trace import Status, StatusCode

load_dotenv()

# USD per million tokens: (input, output). Copy the current numbers from the Claude pricing page.
PRICES = {
    "claude-opus-5-5": (0.0, 0.0),
    "claude-sonnet-5-5": (0.0, 0.0),
    "claude-haiku-5-5": (0.0, 0.0),
}
CACHE_WRITE, CACHE_READ = 1.25, 0.10  # multipliers on the input price (5-minute cache)
LOG = pathlib.Path("logs/spans.jsonl")


class JsonlSpanLog(SpanProcessor):
    """Writes one JSON line per finished span: name, trace id, duration, status, attributes."""

    def on_end(self, span) -> None:
        LOG.parent.mkdir(exist_ok=True)
        record = {
            "trace_id": format(span.context.trace_id, "032x"),
            "span": span.name,
            "duration_s": round((span.end_time - span.start_time) / 1e9, 4),
            "status": span.status.status_code.name,
            **{k: (list(v) if isinstance(v, tuple) else v) for k, v in (span.attributes or {}).items()},
        }
        with LOG.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record) + "\n")


provider = TracerProvider(resource=Resource.create({"service.name": "mini-rag"}))
provider.add_span_processor(JsonlSpanLog())
if os.getenv("TRACE_CONSOLE"):
    provider.add_span_processor(BatchSpanProcessor(ConsoleSpanExporter()))
if os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT"):
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))  # reads endpoint + headers from env
trace.set_tracer_provider(provider)
tracer = trace.get_tracer("mini-rag")
client = anthropic.Anthropic()
_warned = set()


def cost_usd(model: str, usage) -> float:
    price_in, price_out = PRICES.get(model, (0.0, 0.0))
    if price_in == 0 and model not in _warned:
        _warned.add(model)
        print(f"warning: no price for {model} in PRICES, so cost will show as 0")
    cache_write = usage.cache_creation_input_tokens or 0
    cache_read = usage.cache_read_input_tokens or 0
    return (usage.input_tokens * price_in + cache_write * price_in * CACHE_WRITE
            + cache_read * price_in * CACHE_READ + usage.output_tokens * price_out) / 1_000_000


def call_claude(span_name: str = "llm.generate", **params):
    """client.messages.create inside a span that records model, tokens, cost and errors."""
    with tracer.start_as_current_span(span_name) as span:
        span.set_attribute("gen_ai.system", "anthropic")
        span.set_attribute("gen_ai.request.model", params["model"])
        start = time.perf_counter()
        try:
            response = client.messages.create(**params)
        except Exception as err:
            span.record_exception(err)
            span.set_status(Status(StatusCode.ERROR, str(err)))
            span.set_attribute("error.type", type(err).__name__)
            raise
        u = response.usage
        span.set_attribute("gen_ai.usage.input_tokens", u.input_tokens)
        span.set_attribute("gen_ai.usage.output_tokens", u.output_tokens)
        span.set_attribute("gen_ai.usage.cache_read_tokens", u.cache_read_input_tokens or 0)
        span.set_attribute("gen_ai.usage.cache_write_tokens", u.cache_creation_input_tokens or 0)
        span.set_attribute("gen_ai.response.finish_reasons", [response.stop_reason or ""])
        span.set_attribute("llm.cost_usd", round(cost_usd(params["model"], u), 6))
        span.set_attribute("llm.latency_s", round(time.perf_counter() - start, 3))
        return response` },
      { title: "traced_rag.py", lang: "python", src: String.raw`"""Mini-RAG with tracing: every question becomes a trace with retrieve and generate spans.

  python traced_rag.py "What is loss given default?"
  python traced_rag.py --eval      # trace the whole eval set to collect real latency numbers
"""
import json
import sys

from rag import SYSTEM
from retrieval import DEFAULT_STRATEGY, format_sources, retrieve
from tracing import call_claude, tracer

MODEL = "claude-opus-5-5"


def ask(question: str, method: str = "hybrid_rerank", strategy: str = DEFAULT_STRATEGY) -> str:
    with tracer.start_as_current_span("rag.ask") as span:
        span.set_attribute("rag.question", question)
        span.set_attribute("rag.retriever", f"{strategy}/{method}")
        with tracer.start_as_current_span("rag.retrieve") as rspan:
            hits = retrieve(question, method=method, strategy=strategy)
            rspan.set_attribute("rag.sources", [h["source"] for h in hits])
        response = call_claude(
            model=MODEL, max_tokens=16000, system=SYSTEM,
            messages=[{"role": "user", "content": f"<sources>\n{format_sources(hits)}\n</sources>\n\nQuestion: {question}"}],
        )
        answer = next((b.text for b in response.content if b.type == "text"), "")
        span.set_attribute("rag.abstained", answer.startswith("I don't know"))
        return answer


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if sys.argv[1:] == ["--eval"]:
        items = [json.loads(line) for line in open("evalset.jsonl", encoding="utf-8") if line.strip()]
        for it in items:
            ask(it["question"])
            print(f"{it['id']} done")
    elif sys.argv[1:]:
        print(ask(" ".join(sys.argv[1:])))
    else:
        print(__doc__)` },
      { title: "report.py", lang: "python", src: String.raw`"""Summarises logs/spans.jsonl: count, p50/p95 latency per span, tokens and cost for LLM calls."""
import json
import pathlib
from collections import defaultdict

records = [json.loads(line) for line in pathlib.Path("logs/spans.jsonl").read_text(encoding="utf-8").splitlines() if line]
by_span = defaultdict(list)
for r in records:
    by_span[r["span"]].append(r)


def pct(values: list[float], p: float) -> float:
    values = sorted(values)
    return values[min(len(values) - 1, int(p * len(values)))]


print(f"{'span':<14} {'count':>5} {'errors':>6} {'p50 s':>7} {'p95 s':>7}")
for name, rows in sorted(by_span.items()):
    durations = [r["duration_s"] for r in rows]
    errors = sum(r["status"] == "ERROR" for r in rows)
    print(f"{name:<14} {len(rows):>5} {errors:>6} {pct(durations, 0.5):>7.2f} {pct(durations, 0.95):>7.2f}")

llm = [r for r in by_span.get("llm.generate", []) if r["status"] != "ERROR"]
if llm:
    cost = sum(r.get("llm.cost_usd", 0) for r in llm)
    tokens_in = sum(r.get("gen_ai.usage.input_tokens", 0) for r in llm) / len(llm)
    tokens_out = sum(r.get("gen_ai.usage.output_tokens", 0) for r in llm) / len(llm)
    print(f"\nLLM calls: {len(llm)}, avg tokens in/out {tokens_in:.0f}/{tokens_out:.0f}, "
          f"total cost USD {cost:.4f} (USD {cost / len(llm):.5f} per call)")` },
    ],
    leetcode: [
      { name: "26. Remove Duplicates from Sorted Array", url: "https://leetcode.com/problems/remove-duplicates-from-sorted-array/", level: "Easy", hint: "A slow pointer marks where the next unique value goes; a fast pointer scans. Write only when the value changes." },
      { name: "42. Trapping Rain Water", url: "https://leetcode.com/problems/trapping-rain-water/", level: "Hard", hint: "Water at i = min(max left, max right) − height[i]. Two pointers: move the side with the smaller max, since that side's max is the limit." },
    ],
    resources: [
      { t: "OpenTelemetry for Python: getting started", url: "https://opentelemetry.io/docs/languages/python/" },
      { t: "OpenTelemetry GenAI semantic conventions", url: "https://opentelemetry.io/docs/specs/semconv/gen-ai/" },
      { t: "Langfuse docs (LLM tracing, accepts OpenTelemetry)", url: "https://langfuse.com/docs" },
      { t: "Claude pricing", url: "https://platform.claude.com/docs/en/about-claude/pricing" },
      { t: "Claude API errors and rate limits", url: "https://platform.claude.com/docs/en/api/errors" },
    ],
    done: "tracing.py, traced_rag.py and report.py are committed; logs/spans.jsonl has 30+ traces; notes.md has p50/p95 latency per span, cost per question, and one error span you triggered on purpose.",
    interview: "\"A customer says your assistant is slow and expensive. How do you find out why?\" (Trace each request into spans, measure p50/p95 per stage and tokens/cost per call, find the dominant stage, then fix with caching, smaller models, shorter context or streaming.)",
  },

  // ---------------------------------------------------------------- Thu
  "w2-thu": {
    goal: "Thanksgiving: rest. Everything here is optional.",
    objectives: [
      { t: "Take the day off. Rest is part of a 16-week plan, not a break from it.", tip: "If you only do one thing, enjoy the day. Ticking this counts." },
      { t: "Optional: LeetCode Move Zeroes (one easy two-pointer problem, ~15 minutes)." },
      { t: "Optional: re-read notes.md from this week and write one line on what you'd tell a friend about evals.", tip: "That line is the first draft of Saturday's post." },
    ],
    learn: [
      { h: "Why the plan has light days", html: `<p>Consistency over 16 weeks beats intensity over 2. Light days stop small slips from turning into a lost week, and spaced repetition (seeing a problem again after a gap) helps memory more than cramming. If you're behind, use tomorrow's light block to catch up, not today.</p>` },
    ],
    leetcode: [
      { name: "283. Move Zeroes", url: "https://leetcode.com/problems/move-zeroes/", level: "Easy", hint: "Same slow/fast pointer idea as yesterday's Remove Duplicates: copy non-zeros forward, then fill the rest with zeros (or swap as you go)." },
    ],
    done: "You rested. Anything else is a bonus.",
    interview: "Optional, 2 minutes out loud: \"Tell me about something you built recently.\" Describe the mini-RAG and one number from your evals.",
  },

  // ---------------------------------------------------------------- Fri
  "w2-fri": {
    goal: "Learn the levers that cut cost and latency: prompt caching, the Batches API, and picking a smaller model, and measure each one on your own system.",
    objectives: [
      { t: "Read the Learn section and the prompt caching docs.", tip: "~20 minutes. Focus on what's cacheable (a stable prefix), the minimum length, and the usage fields that prove it worked." },
      { t: "Run caching.py and record cache write vs read tokens and latency for the 3 calls.", tip: "Call 1 writes the cache, calls 2–3 read it. If both cache fields stay 0, your prefix is below the minimum length or something in it changed." },
      { t: "Run eval_answers.py with --model claude-haiku-5-5 and --model claude-sonnet-5-5, then compare_runs.py.", tip: "Same retriever, three models. That table of quality vs cost vs latency is exactly what Week 4 asks for on Project 1." },
      { t: "Run batch_eval.py to answer the eval set through the Message Batches API.", tip: "It's asynchronous: most batches finish well within an hour, often in minutes. Note how long yours took and that it was billed at half price." },
      { t: "Fill in the cost & speed notes (template below) and commit everything.", tip: "Finish with a one-line recommendation: which model and settings would you ship for this RAG, and why?" },
      { t: "LeetCode: Sort Colors." },
    ],
    learn: [
      { h: "Prompt caching", html: `<p>Most requests to the same app repeat a long prefix: system prompt, tool definitions, a reference document. <b>Prompt caching</b> lets the API reuse the processed prefix. You mark the end of the stable part with <code>cache_control: {"type": "ephemeral"}</code>; the first request <b>writes</b> the cache (slightly more expensive than normal input), and later requests with the identical prefix <b>read</b> it at about a tenth of the input price and with lower latency. The default cache lives for 5 minutes, refreshed on each hit.</p><ul><li>The prefix must be <b>byte-identical</b>. Put stable content first and anything that changes (the question, retrieved chunks, timestamps) after the cache breakpoint.</li><li>There's a <b>minimum cacheable length</b> (on the order of a thousand or more tokens, depending on the model); shorter prefixes are simply not cached.</li><li>Check <code>usage.cache_creation_input_tokens</code> and <code>usage.cache_read_input_tokens</code> to confirm it works.</li></ul><p>For classic RAG, retrieved chunks change on every question, so the win is caching the system prompt and tools. Caching shines for chat over one long document, agents with large tool sets, and many questions over the same context.</p>` },
      { h: "Batching", html: `<p>The <b>Message Batches API</b> takes many requests at once, processes them asynchronously (most finish within an hour, all within 24 hours) and charges <b>50% of the normal price</b>. Use it for anything nobody is waiting on: eval runs, nightly classification or extraction, backfills. It stacks with prompt caching.</p>` },
      { h: "Choosing a model, and other levers", html: `<ul><li><b>Small vs large.</b> Smaller models (Haiku) are several times cheaper and faster; larger ones (Opus) reason better on hard questions. For grounded RAG answers a small model is often close in quality: your eval tells you whether it is.</li><li><b>Routing</b>: send easy requests to a small model and hard ones to a large model, using a cheap classifier or simple rules.</li><li><b>Effort</b> (Week 1): lower effort means fewer thinking tokens, lower cost and latency.</li><li><b>Fewer input tokens</b>: better retrieval means you can pass 3 chunks instead of 10.</li><li><b>Streaming</b> doesn't reduce total time but cuts perceived latency to the first token.</li></ul><p>In interviews, frame it as a trade-off table (quality, cost per request, p95 latency) backed by your own numbers.</p>` },
    ],
    code: [
      { title: "caching.py", lang: "python", src: String.raw`"""Prompt caching: send the same long prefix 3 times and watch cache writes turn into cache reads."""
import pathlib
import time

import anthropic
from dotenv import load_dotenv

load_dotenv()
client = anthropic.Anthropic()
MODEL = "claude-opus-5-5"

# A long, stable prefix: the first 4 articles (capped at ~80k characters, roughly 20k tokens)
docs = "\n\n".join(p.read_text(encoding="utf-8") for p in sorted(pathlib.Path("data").glob("*.txt"))[:4])[:80_000]
system = [
    {"type": "text", "text": "You are a credit-risk tutor. Answer in 2-3 sentences using only the reference documents."},
    {"type": "text", "text": f"<documents>\n{docs}\n</documents>", "cache_control": {"type": "ephemeral"}},
]

for question in [
    "What is an Altman Z-score used for?",
    "What does Basel III add on top of Basel II?",
    "How is a credit default swap settled?",
]:
    start = time.perf_counter()
    response = client.messages.create(
        model=MODEL, max_tokens=16000, system=system,
        messages=[{"role": "user", "content": question}],
    )
    u = response.usage
    print(f"{time.perf_counter() - start:5.1f}s  input {u.input_tokens:>6}  "
          f"cache write {u.cache_creation_input_tokens or 0:>6}  cache read {u.cache_read_input_tokens or 0:>6}  "
          f"output {u.output_tokens:>5}  | {question}")` },
      { title: "batch_eval.py", lang: "python", src: String.raw`"""Message Batches: answer the whole eval set asynchronously at half price."""
import json
import time

import anthropic
from dotenv import load_dotenv

from rag import SYSTEM
from retrieval import DEFAULT_STRATEGY, format_sources, retrieve

load_dotenv()
client = anthropic.Anthropic()

items = [json.loads(line) for line in open("evalset.jsonl", encoding="utf-8") if line.strip()]
requests = []
for it in items:
    hits = retrieve(it["question"], strategy=DEFAULT_STRATEGY)
    requests.append({
        "custom_id": it["id"],  # letters, digits, _ and - only
        "params": {
            "model": "claude-opus-5-5",
            "max_tokens": 16000,
            "system": SYSTEM,
            "messages": [{"role": "user", "content": f"<sources>\n{format_sources(hits)}\n</sources>\n\nQuestion: {it['question']}"}],
        },
    })

batch = client.messages.batches.create(requests=requests)
print(f"batch {batch.id} submitted with {len(requests)} requests")
start = time.time()
while batch.processing_status != "ended":
    time.sleep(30)
    batch = client.messages.batches.retrieve(batch.id)
    c = batch.request_counts
    print(f"  {int(time.time() - start)}s: {c.processing} processing, {c.succeeded} succeeded, {c.errored} errored")

tokens_in = tokens_out = 0
for entry in client.messages.batches.results(batch.id):
    if entry.result.type != "succeeded":
        print(f"{entry.custom_id}: {entry.result.type}")
        continue
    message = entry.result.message
    tokens_in += message.usage.input_tokens
    tokens_out += message.usage.output_tokens
    text = next((b.text for b in message.content if b.type == "text"), "")
    print(f"{entry.custom_id}: {text[:100]!r}")
print(f"\nfinished in {int(time.time() - start)}s; tokens in/out {tokens_in}/{tokens_out}, billed at 50% of the normal price")` },
      { title: "notes/cost-and-speed.md template", lang: "markdown", src: String.raw`# Cost & speed (Week 2, Friday)

## Prompt caching (caching.py)
| Call | Latency | Cache write | Cache read | Input | Output |
|------|---------|-------------|------------|-------|--------|
| 1    |         |             |            |       |        |
| 2    |         |             |            |       |        |
| 3    |         |             |            |       |        |
Saving on calls 2-3 vs no cache:

## Model comparison (eval_answers.py + compare_runs.py, same retriever)
| Model             | Correct | Faithful | Abstain | p50 latency | Cost / question |
|-------------------|---------|----------|---------|-------------|-----------------|
| claude-haiku-5-5  |         |          |         |             |                 |
| claude-sonnet-5-5 |         |          |         |             |                 |
| claude-opus-5-5   |         |          |         |             |                 |

## Batches (batch_eval.py)
Requests: 30 · time to finish: · cost vs normal:

## Recommendation
For this RAG I would ship ... because ...
When I would route to a bigger model: ...` },
    ],
    leetcode: [
      { name: "75. Sort Colors", url: "https://leetcode.com/problems/sort-colors/", level: "Medium", hint: "Dutch national flag: three pointers (low, mid, high). 0 → swap to low, 2 → swap to high (don't advance mid), 1 → advance mid. One pass." },
    ],
    resources: [
      { t: "Prompt caching", url: "https://platform.claude.com/docs/en/build-with-claude/prompt-caching" },
      { t: "Batch processing (Message Batches API)", url: "https://platform.claude.com/docs/en/build-with-claude/batch-processing" },
      { t: "Models overview (choosing a model)", url: "https://platform.claude.com/docs/en/about-claude/models/overview" },
      { t: "Claude pricing", url: "https://platform.claude.com/docs/en/about-claude/pricing" },
    ],
    done: "notes/cost-and-speed.md is filled in with your caching, model and batch numbers plus a one-line recommendation; caching.py and batch_eval.py are committed; 1 LeetCode problem solved.",
    interview: "\"Your LLM feature costs too much at scale. Walk me through how you'd cut the bill by half without hurting quality.\" (Measure first; cache stable prefixes; batch offline work; route easy requests to a smaller model; trim context with better retrieval; lower effort; prove quality held with the eval set.)",
  },

  // ---------------------------------------------------------------- Sat
  "w2-sat": {
    goal: "Publish post #1: \"What I learned building and evaluating a RAG system\", as a README write-up and a LinkedIn post, backed by your real numbers.",
    objectives: [
      { t: "Collect your numbers: compare_runs.py, the retrieval eval table and report.py output in one place.", tip: "Pick the 3 numbers that tell the story, e.g. recall@5 before/after hybrid + rerank, correct-answer rate, cost per question." },
      { t: "Add an architecture diagram to the README (Mermaid renders natively on GitHub).", tip: "Paste the diagram below inside a fenced code block whose language is mermaid. Keep it to the boxes a reviewer needs to understand the flow." },
      { t: "Write the README \"Results\" section: what you measured, the before/after table, and what didn't work.", tip: "Template below. Honest negatives (\"large chunks hurt recall\") make it more credible, not less." },
      { t: "Write the LinkedIn post (150–250 words) using the template, with one image: the results table or the diagram.", tip: "Lead with a concrete result, not \"Excited to share\". End with a question to invite comments." },
      { t: "Ask one person to read both before posting, then publish and pin the post's link in the repo README.", tip: "Post on a weekday morning (Mon–Wed) if you prefer more reach; writing it today is what counts." },
      { t: "Add the post link and repo link to your job-search tracker's Notes for later applications.", tip: "From Week 10 these links go into every tailored application note." },
    ],
    learn: [
      { h: "Why write it up", html: `<p>For a career switch into AI engineering, public proof beats claims. A recruiter or hiring manager spends ~30 seconds on your profile: a post with a real number (\"hybrid search + reranking took recall@5 from 0.72 to 0.92 on a 30-question eval set\") signals that you build, measure and communicate, which is the FDE job in one sentence.</p>` },
      { h: "A structure that works", html: `<ol><li><b>Hook</b>: the most surprising result, in one line.</li><li><b>What I built</b>: two sentences, plain language, with a link.</li><li><b>What I measured and found</b>: 3 bullets with numbers.</li><li><b>What surprised me / didn't work</b>: one honest lesson.</li><li><b>What's next</b>: Project 1 (NL→SQL agent) as a teaser.</li><li><b>Question to the reader</b>: invites comments, which drives reach.</li></ol><p>Avoid jargon walls, \"game-changer\" adjectives, and employer details. Everything here uses public Wikipedia data, so say so.</p>` },
    ],
    code: [
      { title: "Architecture diagram (Mermaid)", lang: "mermaid", src: String.raw`flowchart LR
    Q[User question] --> R{Hybrid retrieval}
    R -->|BM25| K[Keyword index]
    R -->|vectors| V[(Chroma)]
    K --> F[RRF fusion]
    V --> F
    F --> X[Cross-encoder rerank<br/>top 20 to top 5]
    X --> L[Claude: answer with citations<br/>or 'I don't know']
    L --> A[Answer + sources]
    L -.-> T[Traces: latency, tokens, cost]
    A -.-> E[Eval set: recall@k,<br/>LLM judge, CSV per run]` },
      { title: "README Results section template", lang: "markdown", src: String.raw`## Results

Evaluated on a hand-reviewed set of 30 questions (25 answerable, 5 not) over 20 public Wikipedia
articles on credit risk.

### Retrieval
| Setup                              | Recall@1 | Recall@5 | MRR  |
|------------------------------------|---------:|---------:|-----:|
| Vector only, 800-char chunks       |          |          |      |
| Hybrid (BM25 + vector, RRF)        |          |          |      |
| Hybrid + cross-encoder rerank      |          |          |      |
| + article title prefixed to chunks |          |          |      |

### Answers (LLM judge, calibrated on 10 hand-labelled answers: __% agreement)
| Setup            | Correct | Faithful | Citations OK | Abstains when it should | p50 latency | Cost / q |
|------------------|--------:|---------:|-------------:|------------------------:|------------:|---------:|
| Baseline         |         |          |              |                         |             |          |
| Best retriever   |         |          |              |                         |             |          |

### What didn't work
- ...

### Next
- ...` },
      { title: "LinkedIn post template", lang: "text", src: String.raw`[Hook: one surprising number]
Adding keyword search next to vector search fixed __% of the questions my RAG system was missing.

This week I built and evaluated a small retrieval-augmented generation (RAG) system over 20 public
articles on credit risk, then measured it instead of eyeballing it:

- Retrieval: hybrid search (BM25 + embeddings) plus a reranker took recall@5 from __ to __.
- Answers: an LLM judge, checked against my own labels (__% agreement), scored __% correct and __% faithful to the sources.
- It says "I don't know" on __ of 5 questions it can't answer, instead of making something up.
- Cost: about __ cents per question; caching and a smaller model cut that by __.

What surprised me: [one honest lesson, e.g. bigger chunks made retrieval worse, not better].

Next: an agent that turns plain-English questions into SQL and charts.

Code and full results: [GitHub link]

How do you evaluate the AI features you ship?

#RAG #LLM #AIEngineering` },
    ],
    resources: [
      { t: "GitHub: creating diagrams with Mermaid", url: "https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams" },
      { t: "Mermaid flowchart syntax", url: "https://mermaid.js.org/syntax/flowchart.html" },
      { t: "Hamel Husain: Your AI product needs evals (for framing)", url: "https://hamel.dev/blog/posts/evals/" },
    ],
    done: "The README has a diagram and a Results section with real numbers; the LinkedIn post is published (or scheduled) and linked from the README; both links are in your tracker.",
    interview: "\"Tell me about a project where you measured something and it changed your decision.\" Use this week: what you expected, what the eval showed, what you changed. Practise it in 90 seconds.",
  },
});
