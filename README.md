# Folio

**A personalized research paper assistant for reading, comparing and checking academic papers.**

Folio lets you ask questions about a PDF, compare methods across papers and follow an answer back to the page it cites. Choose your experience level and research interests to tailor explanations and prioritize relevant papers.

[Quick start](#quick-start) · [Try a comparison](#try-a-comparison) · [Architecture](#how-it-works) · [Setup and privacy guide](FOLIO.md)

![Folio library with five research papers, bookmarks and research tools](assets/folio-library.png)

## What you can do

| Task | How Folio helps |
| --- | --- |
| Build a library | Upload text-based PDFs, import arXiv papers, edit metadata, bookmark papers and keep notes. |
| Understand a paper | Ask follow-up questions or get a summary of the problem, method, results and limitations. Click numbered links to inspect the source PDF. |
| Compare studies | Select two to five papers to compare methods, datasets, metrics and limitations side by side. |
| Plan a literature review | Draft a thematic synthesis and explore possible research gaps. Check the evidence before treating a gap as novel. |
| Find related work | Search OpenAlex and see which titles match your profile or bookmarked papers. |
| Export references | Copy or download APA, IEEE or BibTeX drafts using editable paper metadata. |

## Quick start

Use Python 3.11 or later with SQLite FTS5 support. These commands install the dependencies for Folio. The original Gradio app has [separate instructions](UPSTREAM.md).

```sh
git clone https://github.com/venky-iiits/folio-research-assistant.git
cd folio-research-assistant
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r research-requirements.txt
```

On Windows PowerShell, use `py -m venv .venv` and `.\.venv\Scripts\Activate.ps1` for the environment steps.

Choose one model provider. Create a local `project/.env` file or edit your existing one. Keep this file out of Git.

**Gemini** uses the following settings. Replace the placeholder with your own key. Provider charges and quotas may apply.

```dotenv
GOOGLE_API_KEY=your_key_here
LLM_MODEL=gemini-3.5-flash-lite
```

**Ollama** runs locally. Start Ollama, pull a chat model, then set `LLM_MODEL` to the installed model tag in `project/.env`. For example, after running `ollama pull llama3.2:3b`, use `LLM_MODEL=llama3.2:3b`.

Start Folio from the repository root.

```sh
python project/research_app.py
```

Open **[http://127.0.0.1:7861](http://127.0.0.1:7861)**. You can index and browse PDFs without a model. If generation fails, Folio labels the fallback and shows matching excerpts when available.

## Try a comparison

1. In **Add papers**, choose **Load five example papers**. Folio fetches the PDFs from arXiv when requested. A new checkout starts with an empty library.
2. In **Research profile**, choose **Beginner** and enter a goal such as “Understand how Transformers learn language.”
3. Select *Attention Is All You Need* and *BERT*. Open **Compare papers** and ask “Which tasks were evaluated, and can the reported scores be compared directly?”
4. Click a numbered source to check the relevant page. Switch to **Advanced** and repeat the question to examine how the explanation changes.

![Folio comparison of the Transformer and BERT papers with numbered evidence links](assets/folio-comparison.png)

## How it works

```mermaid
flowchart LR
    PDF[PDF upload or arXiv] --> Parse[Extract text by page]
    Parse --> Split[Parent and child chunks]
    Split --> Index[(SQLite FTS5)]
    Question[Question and selected papers] --> Retrieve[BM25 retrieval]
    Index --> Retrieve
    Retrieve --> Generate[Generate answer]
    Profile[Profile and recent chat] --> Generate
    Generate --> Check[Check reference numbers]
    Check --> Result[Answer with PDF page links]
```

Folio uses FastAPI and a browser interface written in HTML, CSS and JavaScript. A two-step LangGraph workflow retrieves evidence and generates an answer. It ranks small passages within each selected paper, then provides surrounding text from the same page to Gemini or Ollama.

**Personalization works in two places.** The reader's level, interests and goal guide the model's explanations. For discovery, Folio reranks OpenAlex results locally. Each distinct matching title term earns two points for a profile match or one for a bookmark-only match. This is a keyword heuristic.

### What changed from the original project

Folio builds on Giovanni Pasqualino’s [Agentic RAG for Dummies](https://github.com/GiovanniPasq/agentic-rag-for-dummies). It extends the document splitter to handle pages in memory and shares model configuration with the original application. Folio adds local accounts, individual libraries, research profiles, academic discovery, comparison tables, citation exports and page-linked evidence.

The original Gradio interface, Qdrant hybrid retrieval and multi-step agent graph remain available separately. Folio uses its own SQLite index and retrieval workflow. No comparative performance improvement has been established.

| Source | Responsibility |
| --- | --- |
| [research_app.py](project/research_app.py) | Local server entry point and model configuration |
| [server.py](project/research/server.py) | Accounts, permissions, history and research APIs |
| [library.py](project/research/library.py) | PDF ingestion, page indexing, arXiv imports and storage |
| [assistant.py](project/research/assistant.py) | Retrieval, personalized prompts and citation checks |
| [web](project/research/web/) | Library interface, discovery ranking and citation formatting |

## Privacy and limitations

- Folio is a local prototype. Everyone using the guest library shares its contents. Register a local account for a separate library. The database in `.research-data/` is unencrypted and excluded from Git.
- PDF indexing runs locally. Gemini requests include selected excerpts, paper titles, your question, preferences and recent conversation context. Ollama supports local inference. Discovery and arXiv imports require internet access.
- Use PDFs with selectable text, up to 25 MB and 250 pages each. Apply OCR to scans first. Tables and equations may lose formatting during extraction.
- A valid reference number proves that a passage exists. Check whether it supports the claim. Verify generated reviews, research gaps and bibliographic metadata before submission.

## Tests

```sh
python -m unittest discover -s tests -v
```

The offline suite uses synthetic PDFs, temporary storage and a mocked model to check account isolation, duplicate uploads, input validation, profile use, page retrieval and invalid references.

## License and credits

See the [MIT license](LICENSE) and [original project documentation](UPSTREAM.md). Folio includes [Lucide icons](project/research/web/lucide.LICENSE), [DM Sans](project/research/web/dm-sans.LICENSE) and [Newsreader](project/research/web/newsreader.LICENSE) under their respective licenses.
