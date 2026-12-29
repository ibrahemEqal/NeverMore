# NeverMore

A single-user, local-first AI workspace. NeverMore connects a private browser interface to local Ollama models or explicitly selected OpenAI cloud models using FastAPI. It stores conversations, writing preferences and manually curated memory on your device.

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
- Localhost-only HTTP server, access token, same-origin request checks, and no web analytics. Local mode does not send prompts to an external model API.
- SQLite database in the ignored data directory.

## Privacy and limitations

Keep the server on loopback; it is not intended for remote or multi-user deployment. The token is held in the browser session and the database is not encrypted by the app. Anyone with OS-level access may read the data. Enable OS-level disk encryption and protect the Ollama process as well. The model can be slow and inaccurate, especially on Intel hardware. Context size is limited and long chats may lose older context. The memory feature is manual, not automatic semantic recall. No shell execution, autonomous agents or web browsing are enabled; cloud mode makes outbound HTTPS requests to OpenAI only.

The first version deliberately uses SQLite and a static browser UI to minimize setup and resource costs. A larger model, semantic retrieval and additional document parsers can be evaluated later. Nothing in the app changes model weights.

## Tests

```sh
python -m unittest discover -s tests -v
```

Tests simulate Ollama and OpenAI streams; actual inference requires your installed local model or a working API key.

## Model and reasoning controls

For more demanding tasks, run `ollama pull qwen3:14b`, reload the page and enable **Deep**. Use `ollama pull qwen3:8b` for a lighter option. No model is downloaded by this app. On first use the picker prefers installed Qwen3 14B, 8B, 4B, then 1.7B, followed by the configured local model. Manual selections persist in this browser. Use a recent Ollama with thinking support.

Deep requests thinking on the listed Qwen3 tags and raises context/output limits from 8192/2048 to 16384/6144 tokens. It can use considerably more memory and CPU. For custom models only budget and instructions change. If the prompt is too large, Ollama can truncate it.

For each question the app considers up to 120 messages from the current conversation, including up to eight recent messages and three older keyword matches. Long messages and attachments use selected excerpts, so details can be missed, particularly for whole-document summaries. Full originals remain in SQLite after a successful response. This is lexical matching, not semantic search. No network tools or automatic access to local files are added.

## OpenAI cloud mode (optional)

If you have an OpenAI API key, start the server from the project folder with the key exported in the same shell. In macOS zsh, you can enter it without printing it or adding the secret to shell history:

```sh
source .venv/bin/activate
read -s "OPENAI_API_KEY?OpenAI API key: "
echo
export OPENAI_API_KEY
uvicorn app:app --host 127.0.0.1 --port 8000
```

Set `NEVERMORE_TOKEN` as described in the setup section if it is not already exported. The key stays in the server environment rather than browser storage or Git. The example environment file is a template; it is not loaded automatically.

The model picker shows cloud options when the key is configured:

- **OpenAI Sol (gpt-6.2-sol)**: balanced everyday reasoning and coding.
- **OpenAI Astra (gpt-6.3-astra)**: demanding reasoning tasks. Higher cost.
- **OpenAI Luna (gpt-6-luna)**: lower-latency, lower-cost tasks.

Use Deep for higher reasoning effort and larger output limits. Leaving Deep disabled reduces reasoning effort and generally improves latency. The cloud mode streams text and reports time to first text and provider token usage when available. Model access depends on the API project; a configured key does not guarantee access to all models.

Cloud processing sends the prompt, selected conversation history, attached text and personal notes to OpenAI. Full current attachment text is included. The app asks for confirmation before its first cloud request in a page session and never automatically falls back to a paid API. Cloud output is capped at 3,072 tokens with Deep off and 8,192 with Deep on. The API request sets store=false; this does not guarantee zero provider retention. Your ChatGPT subscription and API billing are separate. Review https://developers.openai.com/api/docs/pricing and your API usage limits. Never place a real key in Git, chat, screenshots, or client-side JavaScript.
