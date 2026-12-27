"""Compare one Hell Casino build and its terrain through two real UDP receivers."""
import argparse
import json
import os
from pathlib import Path
import subprocess


def main():
    tools = Path(__file__).resolve().parents[2] / "build/stock-nav"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("server", type=Path, nargs="?", default=Path("build/hellcasino"),
                        help="executable to test with the current directory's terrain.txt")
    args = parser.parse_args()
    cpus = sorted(os.sched_getaffinity(0))
    # Prefer separate CPUs for the drains, but allow a smaller test machine.
    server_cpus = ",".join(map(str, cpus[:2]))
    drains = cpus[2:4] or cpus
    library = (tools / "forward.so").resolve(strict=True)
    env = dict(os.environ)
    for key, value in dict(PORT=28400, CROWD=28000, HOTSPOT_SEED=594494449,
                           CHASE_PERCENT=40, WARM_TICKS=1650, SAMPLE_TICKS=180).items():
        env.setdefault(key, str(value))
    readers = []
    try:
        for i in range(2):
            reader = subprocess.Popen([
                "taskset", "-c", str(drains[i % len(drains)]), tools / "udp-drain", str(i), env["CROWD"]
            ], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            readers.append(reader)
            line = reader.stderr.readline()
            if line != b"ready\n":
                raise SystemExit(line.decode().strip() or "UDP receiver failed to start")
        env.update(BIND_ADDRESS="127.0.0.1", REPLAY_CLOCK="1", FANOUT_WORKERS="2",
                   CASINO_REFERENCE_MAP=str(Path("terrain.txt").resolve(strict=True)))
        run = subprocess.run([
            "taskset", "-c", server_cpus, "env", f"LD_PRELOAD={library}", args.server.resolve(strict=True)
        ], stdout=subprocess.PIPE, env=env, check=True)
    finally:
        for reader in readers:
            reader.terminate()
        # Both drains empty their queues before reporting, including the last tick.
        outputs = [reader.communicate() for reader in readers]
    for reader, (_, errors) in zip(readers, outputs):
        if reader.returncode:
            raise SystemExit(errors.decode().strip() or "UDP receiver failed")
    result = json.loads(run.stdout)
    result["received_payload_bytes"] = sum(json.loads(out)["bytes"] for out, _ in outputs)
    print(json.dumps(result))
    if result["sent_payload_bytes"] != result["received_payload_bytes"]:
        raise SystemExit("UDP sender and receiver byte totals differ")


if __name__ == "__main__":
    main()
