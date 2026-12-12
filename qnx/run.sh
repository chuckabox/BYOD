#!/bin/sh
# Keeps byodd running as the site's demo board, from boot (the image's post_startup.sh starts this in the background).
# byodd quits when the relay drops or goes quiet; this starts a fresh one a few seconds later. It keeps the same code
# (-k code: the code and its key live in /data/byod/code), so phones and the site's QR carry on.
# At boot the network may not be up yet, so the first tries fail until it is.
#   /data/byod/run.sh [relay]      (default: our live site)
cd /data/byod || exit 1
relay=${1:-wss://byod-va9q.onrender.com}
while true; do
    # The playground's programs stop with byodd; this catches any left by a byodd killed outright.
    slay -f -Q blink button tilt_alarm answer buzzer keys theremin > /dev/null 2>&1
    ./byodd -p -k code "$relay" > byodd.log 2>&1
    echo "$(date) byodd stopped: $(tail -1 byodd.log)" >> restarts.log
    sleep 5
done
