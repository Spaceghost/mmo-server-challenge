# Hell Casino · films for PR #3

[Watch the 31-second tour](https://raw.githubusercontent.com/Spaceghost/mmo-server-challenge/hellcasino-media/voyage.mp4) · [Watch the 33-second server walkthrough](https://raw.githubusercontent.com/Spaceghost/mmo-server-challenge/hellcasino-media/server.mp4)

The silent films have captions built into the picture. These are companion files for [the submission](https://github.com/arjaythedev/mmo-server-challenge/pull/3). The source game is [8e8a102](https://github.com/Spaceghost/mmo-server-challenge/tree/8e8a102ac70ef67b53334f237fbeb7506929fbfa/submissions/hell-casino-spaceghost).

## On deck

The first film uses the 3,840 × 2,400 master captured by [the in-engine recorder](https://github.com/Spaceghost/mmo-server-challenge/blob/8e8a102ac70ef67b53334f237fbeb7506929fbfa/submissions/hell-casino-spaceghost/doom/lantern/record.mjs). It follows a tip, the casino tables, JFBuild, the fighting rings and the grand stair. The small preview combines four excerpts. The caption script is in `voyage.ass`.

## Under load

The first two diagrams illustrate one jump and one viewing circle. At 13 seconds, the chart starts replaying the recorded demand from route 718494030. Both curves use the same challenge seed. “Original” means Hell Casino at f71818a. “Revised” means the updated Hell Casino server. Only the route seed comes from PR #18. The last screen averages all four gradual admission runs.

The traces cover five simulated minutes at 28,000 players. CPU excludes measured input and decode callbacks. The 40 Gbit/s line is a reference for demand. The local replay cannot establish a live score. See [measurements and limitations](https://github.com/Spaceghost/mmo-server-challenge/tree/8e8a102ac70ef67b53334f237fbeb7506929fbfa/submissions/hell-casino-spaceghost/research/scaling#gradual-admission).

To render the second film, point HC at the submission directory from that revision. Run the following with Python 3, Pycairo, Liberation Sans and Serif, and FFmpeg with libx264 installed.

```sh
export HC=/path/to/mmo-server-challenge/submissions/hell-casino-spaceghost
python3 explain.py | ffmpeg -f rawvideo -pixel_format bgra -video_size 1280x720 -framerate 20 -i - -pix_fmt yuv420p -threads 2 -c:v libx264 -crf 17 -preset veryfast -movflags +faststart server.mp4
```

## Animated previews

The four [PR previews](gallery/) use the [259d383 game build](https://github.com/Spaceghost/mmo-server-challenge/tree/259d383e1dc44d9eb788ed19253da821c444a4b2/submissions/hell-casino-spaceghost). The saloon, split screen and stair crossing come from the newer 4K camera tour. The chart plays back both builds on the same route, from the raw 6,000-tick traces in `research/scaling/load.json.gz`. Each loop has a matching still for readers who prefer reduced motion.

To render the GIFs, set HC as above, with the silent 30 fps 3840 × 2400 tour in `$HC/build/riverboat-4k.mp4`. Run the commands from a scratch folder. The script uses Pillow, Pycairo, P052, Liberation Sans and Mono, FFmpeg and Gifsicle 1.95.

```sh
python3 /path/to/gallery/previews.py extract saloon tables crossing logbook
for pair in saloon/020 tables/001 crossing/070 logbook/077; do
  ffmpeg -i "$pair.png" -frames:v 1 -pix_fmt yuvj444p -q:v 2 "${pair%/*}.jpg"
done
```

### The coin, the quays and the comparison

[Six more loops](gallery/encore.py) use the camera tour, the in-game atlases and the [archives present at 7707b49](https://github.com/Spaceghost/mmo-server-challenge/tree/7707b495e69ab0cee16ebb733556af013e4409e1/submissions/hell-casino-spaceghost).

* **House coin** slows the toss and places the eight turning faces and two duet notes beside it. The enlarged coin and notes are details from the sprite sheets. A duet in the game requires a second passenger.
* **Three windows** shows the paddlewheel gallery, Bonded Freight and Dead Letter Quay at the same time.
* **Through the glass** moves a divider across matched views from [the comparison page](https://github.com/Spaceghost/mmo-server-challenge/blob/7707b495e69ab0cee16ebb733556af013e4409e1/submissions/hell-casino-spaceghost/web/compare.html). The original is f71818a. The revised views use the same camera positions.

### Reading the charts

* [Four routes](gallery/atlas.gif) compares the original and revised builds in the [gradual-admission archive](https://github.com/Spaceghost/mmo-server-challenge/tree/7707b495e69ab0cee16ebb733556af013e4409e1/submissions/hell-casino-spaceghost/research/scaling#gradual-admission). Each marker is the end of a bar starting at zero. The CPU and rate columns have separate scales. The changes compare the means over all four routes.
* [Three loads](gallery/burst.gif) uses the [Openwater route](https://github.com/Spaceghost/mmo-server-challenge/tree/7707b495e69ab0cee16ebb733556af013e4409e1/submissions/hell-casino-spaceghost/research/scaling#openwaters-route-at-three-populations) with Hell Casino build 452b788. Each curve shows IPv4 demand over the last 20 ticks. The gold line is a constant 40 Gbit/s. Queue time is the largest backlog remaining at the end of a 50 ms slot, expressed as time to transmit at that rate.
* [Seventeen trials](gallery/trials.gif) plots each result in [local-holds.json](https://github.com/Spaceghost/mmo-server-challenge/blob/7707b495e69ab0cee16ebb733556af013e4409e1/submissions/hell-casino-spaceghost/research/scaling/local-holds.json). Separate shapes mark passes, failures and void runs. All three count toward the total attempted. Vertical offsets separate overlapping points. The trials shared a machine with other work. Builds and thread assignments varied.

Use the same scratch folder and tools as above. The 4K footage must be available to extract the coin toss and the three windows. The other four animations need only the checked-in assets and measurements.

```sh
python3 /path/to/gallery/previews.py extract
python3 /path/to/gallery/encore.py tip ports glass atlas burst trials
```
