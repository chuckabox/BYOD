#!/bin/sh
# Keeps byodd running as the site's demo board, from boot (the image's post_startup.sh starts this in the background).
# byodd quits when the relay drops or goes quiet; this starts a fresh one, with a new code, a few seconds later.
# At boot the network may not be up yet, so the first tries fail until it is.
#   /data/byod/run.sh [relay]      (default: our live site)
cd /data/byod || exit 1
relay=${1:-wss://byod-va9q.onrender.com}
while true; do
    ./byodd -p "$relay" > byodd.log 2>&1
    echo "$(date) byodd stopped: $(tail -1 byodd.log)" >> restarts.log
    sleep 5
done
