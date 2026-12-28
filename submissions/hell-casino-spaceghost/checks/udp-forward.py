"""Exercise both UDP receive layouts on Linux after building the stock-nav tools."""
import json
import os
from pathlib import Path
import subprocess
import sys

entry = Path(__file__).resolve().parents[1]


def receive(count, *options):
    run = subprocess.run(
        [sys.executable, "-B", "research/scaling/forward.py", *options],
        cwd=entry, check=True, stdout=subprocess.PIPE, timeout=180,
        env={
            "PATH": os.environ["PATH"], "PORT": os.getenv("PORT", "28400"),
            "CROWD": str(count), "WARM_TICKS": "65", "SAMPLE_TICKS": "25",
        },
    )
    result = json.loads(run.stdout)
    assert result["online"] == count
    assert result["tick_ends"] == count * 25
    assert result["errors"] == result["incomplete"] == result["tick_gaps"] == 0
    assert result["sent_payload_bytes"] == result["received_payload_bytes"] > 0
    if "--per-player" in options:
        assert result["player_sockets"] == count and result["mismatched_players"] == 0
    return result["received_payload_bytes"], result["state_records"]


if __name__ == "__main__":
    # One empty receiver, the first repeated port ordinal, and an odd final shard.
    for players in (1, 17, 4099):
        shared = receive(players)
        dedicated = receive(players, "--per-player")
        assert shared == dedicated, (players, shared, dedicated)
        print(f"Both layouts delivered {shared[0]:,} bytes for {players:,} players.")
