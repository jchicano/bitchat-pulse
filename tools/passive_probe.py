#!/usr/bin/env python3
"""Passive read-only Nostr probe (phase 0 verification).

Sends REQ subscriptions only (never EVENT/NOTICE/CLOSE abuse), and records
ONLY event metadata: kind, created_at, tag keys present. Never stores content,
pubkeys, nicknames or event ids — per AGENTS.md privacy rules.
"""
import asyncio, json, sys, time
import websockets

RELAY = sys.argv[1] if len(sys.argv) > 1 else "wss://bitchat.nostr1.com"
SECONDS = int(sys.argv[2]) if len(sys.argv) > 2 else 60

async def main():
    print(f"connect {RELAY} (passive REQ only, {SECONDS}s)")
    async with websockets.connect(RELAY, open_timeout=15) as ws:
        subs = {
            "sub-geo": [{"kinds": [20000, 20001]}],
            "sub-nip66": [{"kinds": [30166, 10166]}],
        }
        for name, f in subs.items():
            await ws.send(json.dumps(["REQ", name] + f))
        counts, tagkeys, gl = {}, {}, {}
        oldest = newest = None
        t0 = time.time()
        try:
            while time.time() - t0 < SECONDS:
                try:
                    msg = json.loads(await asyncio.wait_for(ws.recv(), timeout=5))
                except asyncio.TimeoutError:
                    continue
                if not isinstance(msg, list) or msg[0] != "EVENT":
                    continue
                ev = msg[2]
                k = ev.get("kind")
                counts[k] = counts.get(k, 0) + 1
                tagkeys.setdefault(k, set()).update(t[0] for t in ev.get("tags", []) if t)
                # Privacy-preserving: only the LENGTH of 'g' values, never the value.
                for t in ev.get("tags", []):
                    if len(t) >= 2 and t[0] == "g":
                        gl.setdefault(k, {}).setdefault(len(t[1]), 0)
                        gl[k][len(t[1])] += 1
                ca = ev.get("created_at")
                if ca:
                    oldest = ca if oldest is None else min(oldest, ca)
                    newest = ca if newest is None else max(newest, ca)
        finally:
            for name in subs:
                await ws.send(json.dumps(["CLOSE", name]))
    print("RESULT counts_by_kind:", counts)
    print("RESULT tag_keys_by_kind:", {k: sorted(v) for k, v in tagkeys.items()})
    print("RESULT g_tag_length_hist_by_kind:", {k: dict(sorted(v.items())) for k, v in gl.items()})
    print("RESULT created_at range:", oldest, "-", newest, f"(now={int(time.time())})")

asyncio.run(main())
