# Folio research workspace

Folio is a local, single-computer research assistant built on Giovanni Pasqualino’s [Agentic RAG for Dummies](https://github.com/GiovanniPasq/agentic-rag-for-dummies). The original Gradio tutorial remains available with its original launcher. Folio uses a separate database and interface.

## Start the app

From the repository root, run the following on macOS or Linux with the existing environment.

```sh
.venv/bin/python project/research_app.py
```

Open [Folio](http://127.0.0.1:7861) and keep the process running. Use Ctrl+C to stop it. For a fresh checkout, create a Python 3.11+ environment first.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r research-requirements.txt
```

On Windows use `.venv\Scripts\python.exe` in place of `.venv/bin/python`. SQLite must support FTS5.

## Configure a model

Folio reads `project/.env` and respects environment overrides. Set `GOOGLE_API_KEY` for the default Gemini model, `gemini-3.5-flash-lite`. Keep keys private. API calls may incur provider charges. For local inference, start Ollama with a downloaded model and set `LLM_MODEL` to its tag in the shell before starting Folio. A non-Gemini model name selects Ollama.

PDF indexing runs locally. Asking a question or running an analysis passes retrieved passages, paper titles, your question, up to two recent question and answer pairs, and profile preferences to the configured model. If inference fails, Folio shows excerpts and a warning. OpenAlex receives submitted searches. arXiv receives paper requests.

## Try a research session

1. Open the account menu and register for an isolated library. The guest library is shared by anyone using this server.
2. Under **Research profile**, choose your experience level, enter a topic such as efficient transformers and describe your goal.
3. Use **Add papers** to import a numeric arXiv ID, load five public examples, or upload text-based PDFs. Each file is limited to 25 MB, 250 pages and 1.5 million extracted characters. Scans need OCR first.
4. Open a paper to edit its metadata, save notes or ask a question. Try asking how the authors evaluated their approach. Click a numbered reference to inspect its PDF page. The page number counts from the start of the file.
5. Select two to five papers and choose **Compare papers**. Run the comparison with the button beneath the question box. Optional text focuses the comparison. Other tools can draft a review or suggest research gaps. History is shared across tools for the same set of papers.
6. Check citation metadata before copying or exporting APA, IEEE or BibTeX drafts. PDF metadata may omit publication information or use a creation date different from the publication year.
7. In **Discover**, search OpenAlex. Folio reorders the returned results by title words shared with your interests, goal and saved papers. Import recognized arXiv links directly. For other sources, obtain an authorized PDF and upload it.

## Implementation and evaluation

Folio shares the repository's document splitter and model factory. It runs a separate LangGraph retrieval and generation workflow. Each PDF page is split into parent passages and overlapping child chunks. SQLite FTS5 ranks matching child chunks with BM25 within each selected paper. The model receives bounded parent context. This workflow does not start the tutorial’s Qdrant database or its original agent graph.

References are checked for valid source numbers. This cannot establish that every generated claim is true or that a proposed research gap is novel. Check original pages, especially for tables, equations and multi-column PDFs. For a project evaluation, label expected pages for a set of questions, measure the fraction found among the returned sources, and grade cited claims against the original text. Compare beginner and advanced answers to the same questions using a consistent rubric.

Run offline tests from the root with `.venv/bin/python -m unittest discover -s tests -v`. They use synthetic PDFs, temporary storage and a mocked model.

## Local data and attribution

The ignored `.research-data/` directory contains SQLite data including original PDFs, extracted text, account records, preferences, notes and chat history. Set `RESEARCH_DATA` to change its location. Passwords are salted and hashed. The database is unencrypted. Keep the server on loopback and use a trusted computer. This local prototype has no email verification or account recovery.

Keep the upstream MIT notice in LICENSE. The interface uses Lucide icons, DM Sans and Newsreader with their respective license files under `project/research/web/`. Example PDFs are fetched from arXiv and excluded from Git.
