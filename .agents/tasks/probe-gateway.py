#!/usr/bin/env python3
"""Find the largest prompt that completes inside the gateway timeout."""
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request


def sh(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True).stdout.strip()


key = sh("docker exec iquote-api printenv OLLAMA_API_KEY")
catalogue = sh(
    'docker exec iquote-db sh -c \'psql -U $POSTGRES_USER -d $POSTGRES_DB -t -A -c '
    '"SELECT json_agg(s)::text FROM (SELECT id, name, unit, \\"defaultPrice\\" '
    'FROM \\"ServiceItem\\" WHERE active = true LIMIT 500) s;"\''
)
items = json.loads(catalogue or "[]")


def run(label, system_prompt, question, timeout=180):
    body = json.dumps({
        "model": "qwen2.5:1.5b-instruct",
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": question},
        ],
        "stream": False,
        "options": {"temperature": 0.2},
    }).encode()
    request = urllib.request.Request(
        "http://10.240.4.1:11435/api/chat",
        data=body,
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + key},
    )
    start = time.time()
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            payload = response.read().decode()
            code = response.status
    except urllib.error.HTTPError as error:
        print("%-16s HTTP %s after %5.1fs" % (label, error.code, time.time() - start))
        return None
    except Exception as error:  # noqa: BLE001
        print("%-16s FAILED after %5.1fs (%s)" % (label, time.time() - start, type(error).__name__))
        return None
    elapsed = time.time() - start
    parsed = json.loads(payload)
    prompt_tokens = parsed.get("prompt_eval_count") or 0
    out_tokens = parsed.get("eval_count") or 0
    rate = (out_tokens / elapsed) if elapsed and out_tokens else 0
    print("%-16s http=%s %5.1fs prompt_tok=%-6s out_tok=%-5s rate=%.1f tok/s" % (
        label, code, elapsed, prompt_tokens, out_tokens, rate))
    print("                 %s" % str(parsed.get("message", {}).get("content"))[:200].replace("\n", " "))
    return elapsed


which = sys.argv[1] if len(sys.argv) > 1 else "all"

if which in ("all", "small"):
    run("no-catalogue", "You are iQuote Assistant. Answer briefly.", "How many catalogue items do I have?")
if which in ("all", "trim"):
    run("trimmed-60", "You are iQuote Assistant. Live catalogue: " + json.dumps(items[:60]), "How many catalogue items do I have?")
if which in ("all", "mid"):
    run("trimmed-20", "You are iQuote Assistant. Live catalogue: " + json.dumps(items[:20]), "How many catalogue items do I have?")
if which in ("all", "big"):
    run("full-142", "You are iQuote Assistant. Live catalogue: " + json.dumps(items), "How many catalogue items do I have?")
