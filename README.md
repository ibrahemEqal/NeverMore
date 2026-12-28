# NeverMore

A single-user, local-first AI workspace. NeverMore connects a private browser interface to a local Ollama model using FastAPI. It stores conversations, writing preferences and manually curated memory on your device.

## Run locally on macOS

1. Install and start Ollama using its official macOS application: https://ollama.com/download
2. Download the initial model in Terminal:

   ```sh
   ollama pull qwen3:4b
   ```

3. In the repository directory:

   ```sh
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   export NEVERMORE_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
   printf 'Access token: %s\n' "$NEVERMORE_TOKEN"
   export NEVERMORE_MODEL=qwen3:4b
   uvicorn app:app --host 127.0.0.1 --port 8000
   ```

4. Open http://127.0.0.1:8000 and paste the token printed in Terminal.

Save your token in a password manager if you want to reuse it. Never commit a real token. To use a different installed model, set NEVERMORE_MODEL before starting Uvicorn.

## Features

- Streaming answers with local Ollama inference.
- Multiple persistent conversations and deletion.
- Arabic and English input and replies, with direction-aware message text.
- Editable response style and manually managed personal notes supplied as model context.
- Text attachments: TXT, Markdown, CSV, JSON and LOG; maximum 20,000 characters. Attachments are stored with the message.
- Localhost-only HTTP server, access token, same-origin request checks, and no external model API or web analytics.
- SQLite database in the ignored data directory.

## Privacy and limitations

Keep the server on loopback; it is not intended for remote or multi-user deployment. The token is held in the browser session and the database is not encrypted by the app. Anyone with OS-level access may read the data. Enable OS-level disk encryption and protect the Ollama process as well. The model can be slow and inaccurate, especially on Intel hardware. Context size is limited and long chats may lose older context. The memory feature is manual, not automatic semantic recall. No shell execution, autonomous agents, or internet access is enabled.

The first version deliberately uses SQLite and a static browser UI to minimize setup and resource costs. A larger model, semantic retrieval and additional document parsers can be evaluated later. Nothing in the app changes model weights.

## Tests

```sh
python -m unittest discover -s tests -v
```

Tests use a simulated Ollama response; real inference needs the installed model on your computer.

## Model and reasoning controls

For more demanding tasks, run `ollama pull qwen3:14b`, reload the page and enable **Deep**. Use `ollama pull qwen3:8b` for a lighter option. No model is downloaded by this app. On first use the picker prefers installed Qwen3 14B, 8B, 4B, then 1.7B, followed by the configured local model. Manual selections persist in this browser. Use a recent Ollama with thinking support.

Deep requests thinking on the listed Qwen3 tags and raises context/output limits from 8192/2048 to 16384/6144 tokens. It can use considerably more memory and CPU. For custom models only budget and instructions change. If the prompt is too large, Ollama can truncate it.

For each question the app considers up to 120 messages from the current conversation, including up to eight recent messages and three older keyword matches. Long messages and attachments use selected excerpts, so details can be missed, particularly for whole-document summaries. Full originals remain in SQLite after a successful response. This is lexical matching, not semantic search. No network tools or automatic access to local files are added.
