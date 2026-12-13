![The BYOD playground, its demo phone joined to our QNX: the drawn phone is tipped over, with "hello from QNX" on its screen, key a lit and its torch on. Around it, each part of the phone is named with the QNX file it became, like /dev/phone/1/tilt reading 41.0 28.0 and /dev/phone/1/buttons reading a down](submission/shots/hero.png)

# BYOD

Bring your own device. No microcontroller? Your phone is one. Scan a code and QNX 8.0 gets a button, a light, a buzzer, a screen and a tilt sensor,
so you can start building hardware today.

- Try it: [byod-va9q.onrender.com/play](https://byod-va9q.onrender.com/play), the playground
- Learn it: [Hardware 101 on QNX 8.0, with your phone as the microcontroller](https://byod-va9q.onrender.com/codelab), our codelab (the same steps are in [docs/byod-hardware-101.md](docs/byod-hardware-101.md))

There's nothing to sign up for. Open the playground and scan its code with your phone (Android Chrome does
everything; an iPhone can't buzz or light its torch from a web page). No phone to hand? Drag the drawn demo phone
instead, and it joins our QNX the same way. Our QNX is a virtual machine on our own PC, because its licence keeps it
off rented cloud servers. That PC can't stay on all the time, so while it's off a small backup in our web server
answers your phone the same way, and the page says "connected" instead of naming QNX until our QNX is back.

## What it does

1. byodd, our program for QNX, joins the site and gets a code. `cat /dev/phone/pair` draws it as a QR code in the
   QNX shell.
2. You scan the code and tap join. The phone says it's connected and which phone it is, and QNX now has a folder for
   it: `/dev/phone/1/` holds `tilt`, `motion`, `buttons`, `screen`, `buzz`, `torch`, `sound` and `status`.
3. **Try this first:** tip the phone and run `cat /dev/phone/1/tilt`, and the numbers follow your hand. Run
   `echo 300 > /dev/phone/1/buzz` and the phone in your hand buzzes. The playground shows the same thing without a
   QNX of your own.
4. Lock the phone (or lose signal) and QNX says so: its files answer "Host is down" and `status` says gone, so
   a program never reads old numbers as new ones. Unlock it and it carries on as the same phone.
5. A friend scans the same code and becomes phone 2, with their own folder.

It doesn't pretend to be a real chip yet. There's no I2C or GPIO to wire to, only files, and the timing is a web
page's, so it's for learning and prototyping, not for anything that needs exact timing.

## Where QNX shows

byodd is a QNX resource manager: a program that answers the file system's messages itself. `/dev/phone/1/tilt` is a
file only because byodd answers for it. Everything here is in `qnx/byodd.c` unless it says otherwise.

- Who may write is a custom QNX ability. Anyone can read a phone, but making it buzz, show text, light its torch
  or beep needs root or the ability `byod/write`. byodd makes the ability at start with `procmgr_ability_create()`
  and asks the kernel on each write with `iofunc_client_info_able()` (`may_write()`). Anyone else gets "Operation
  not permitted". To let a program run as another user write, grant it with QNX's `on`:
  `on -u 100 -A nonroot,allow,able=byod/write ./blink`. ([Our run](docs/proof.md#who-may-write-is-a-qnx-ability).)
- Programs sleep until a phone changes. `io_notify()` takes `select()` and `ionotify()` requests on every
  phone file, and `changed()` wakes them with `iofunc_notify_trigger()`. Each open remembers the last change it read
  in our own OCB, the record QNX keeps for each open (`struct ocb`, made in `ocb_calloc()`), so `select()` says ready only when there's something new
  for that reader. `qnx/examples/watch.c` waits with `ionotify()` and pulses, and `byod_wait()` in `qnx/byod.h`
  with `select()`. ([watch waking](docs/proof.md#a-program-sleeps-until-a-phone-changes-and-a-quiet-phone-is-gone), and
  [`select()` waking](docs/selftest.txt) in our self-check.)
- Dropouts come from a QNX timer. A `timer_create()` timer sends a pulse every <!--claim:check_ms-->100<!--/claim--> ms into
  byodd's own message loop (`pulse_attach()`, `on_tick()`), and `check()` marks a phone gone once it has been
  silent for <!--claim:timeout_s-->1.5<!--/claim--> s (`-t` changes it). Our self-check measured a quiet phone going
  gone just over 1.5 s after its last sample ([selftest.txt](docs/selftest.txt)).
- byodd runs on one thread with no locks. The relay's socket joins the same loop as the file messages through `select_attach()`
  (`on_relay()`), so a phone's new sample and a program's read never race. `pidin` shows the one thread
  ([our run](docs/proof.md#its-qnx-80-and-byodd-is-one-thread)).
- byodd's loop runs at a fixed priority: `main()` puts the loop at round-robin priority <!--claim:priority-->20<!--/claim--> with
  `pthread_setschedparam()`, above a normal program's 10, and the timer's pulse carries the same priority (`-P`
  changes it). `pidin` lists byodd as `20r` between messages ([our run](docs/proof.md#its-qnx-80-and-byodd-is-one-thread)).
  A message (a program's read or write) is handled at its sender's priority, as QNX does for every message, so
  right after one `pidin` can show `10r`.
- The phone files are ordinary QNX paths. `attach()` puts each path in QNX's namespace with `resmgr_attach()`, and `io_read()`
  and `io_write()` answer them. A `cat` or an `echo` in the shell is a message to byodd, which is why the
  one-liners below work with no library ([our run](docs/proof.md#a-phone-is-ordinary-files)).

We tried the write rule on our QNX (12 Dec 2026): `blink` run as user 100 stopped with "Operation not permitted",
the same with `byod/write` granted blinked the torch, and root with the ability taken away (`on -A
root,deny,able=byod/write`) was refused too.

## Why QNX

BYOD is for the people QNX Everywhere's free licence is for: students, university courses, hobbyists and hackathon
teams, many of them on a QNX virtual machine with no microcontroller at all.

- What they learn is how QNX hardware works. A real QNX driver is a resource manager too, so a program written
  against `/dev/phone/1/torch` uses the same `open()`, `read()`, `write()` and `select()` it would on real hardware. Moving
  to real hardware later changes the path, not the program.
- The part a program relies on is bounded. byodd's dropout check runs on a timer pulse at a fixed priority above a
  normal program's, so a busy program at normal priority can't hold it up, and a program learns that its phone is
  gone within the timeout and one tick. Reads and writes run at the calling program's own priority, as with any QNX
  driver.
- The phone's side isn't real time, and we don't claim it is. Wi-Fi and the relay add delays nobody can bound, which
  is why BYOD is for learning and prototyping. But a late phone is always reported as gone, never
  passed off as fresh.

## Hardware 101

These are the four programs most people write on their first microcontroller, as plain QNX programs with your phone as
the microcontroller. Each is a short C file in `qnx/examples/`, and each also works as a one-line shell loop. We ran all four on our
QNX against a Pixel phone (12 Dec 2026).

1. Blink an LED (`qnx/examples/blink.c`): the phone's torch goes on and off every half second.
2. Read a button (`qnx/examples/button.c`): QNX counts your taps on a to d and shows the count on the phone's screen.
3. A tilt alarm (`qnx/examples/tilt_alarm.c`): tip the phone past 30 degrees and it buzzes until you level it.
4. A buzzer (`qnx/examples/buzzer.c`): a scale up and back down on the phone's speaker.

Our codelab, [Hardware 101 on QNX 8.0, with your phone as the microcontroller](docs/byod-hardware-101.md), goes through all
four from a bare Windows PC: QNX in VirtualBox, pairing the phone, the shell, then the C. The playground runs the
codelab's blink, button and buzzer programs on our QNX for your phone, plus three for fun: `keys.c` (a to d play
notes), `theremin.c` (tip the phone and it plays a tune) and `answer.c` (shake it for a yes or no answer).

And one for when a phone drops out. `qnx/examples/watch.c` keeps an eye on several phones at once: it asks byodd,
with QNX's `ionotify()`, to send it a pulse when a phone's status changes, then sleeps until one comes, so it never
polls. Lock one phone and it says so, and the others carry on. Every phone file works with `select()` and
`ionotify()` like this, and the C helper's `byod_wait()` uses `select()` the same way.

<details><summary>The same four in the shell</summary>

```
while true; do echo 1 > /dev/phone/1/torch; sleep 0.5; echo 0 > /dev/phone/1/torch; sleep 0.5; done
while true; do cat /dev/phone/1/buttons; sleep 0.2; done
while true; do set -- $(cat /dev/phone/1/tilt); [ "${1%.*}" -gt 30 ] && echo 300 > /dev/phone/1/buzz; sleep 0.2; done
for hz in 262 294 330 349 392 440 494 523; do echo $hz 250 > /dev/phone/1/sound; sleep 0.3; done
```

</details>

<details><summary>Your own program, with the C helper</summary>

`qnx/byod.h` is one header (nothing to link) with a call per part of the phone: `byod_torch`, `byod_buttons`,
`byod_tilt`, `byod_motion`, `byod_buzz`, `byod_sound`, `byod_screen`, plus `byod_live` and `byod_wait`.

```c
#include "byod.h"

int main(void) {
    double beta, gamma;
    byod_wait(1);                                  // until phone 1 is live
    byod_torch(1, 1);                              // torch on
    if (byod_tilt(1, &beta, &gamma) == 0) printf("tilted %.0f %.0f\n", beta, gamma);
    return 0;
}
```

When a phone locks or loses signal, every call fails with `EHOSTDOWN` (the "Host is down" error), so a program
never reads its old numbers as if they were new. The four examples print that the phone is gone and wait for it to
come back. Build them with `qnx\build.bat`; the steps to copy and run them on QNX are in `qnx/README.md`.

</details>

## How it's built

Three parts talk over secure WebSockets. On QNX, byodd (`qnx/byodd.c`, C) is the resource manager above, with our
own small WebSocket client over QNX's OpenSSL 3 (`qnx/ws.c`). The site and relay (`server.js`, `server/relay.js`,
Node) run on Render, and the relay pairs a QNX with its phones by code and never passes messages between pairs. The
phone page (`src/phone/`, React) reads the phone's motion sensors and buttons and does what QNX writes.

```mermaid
flowchart LR
  subgraph VM["VirtualBox: QNX 8.0 x86_64"]
    APP["Programs: cat, echo, Hardware 101 (C)"] -- "open, read, write /dev/phone/..." --> RM["byodd, a resource manager (C)"]
  end
  RM -- "wss, JSON" --> RELAY["Site and relay on Render (Node)"]
  PHONE["Phone: the BYOD page in Chrome"] -- "wss, JSON" --> RELAY
```

The part that took longest was knowing when the link had died. Render's proxy answers WebSocket pings itself, so a
QNX that had frozen or lost its network still looked connected, and the site kept saying "live". Now byodd sends
the relay a heartbeat on a QNX timer pulse, and the relay drops a QNX whose heartbeat stops. byodd quits when the
relay stops answering, and `qnx/run.sh` starts a fresh one. We tested it by cutting the VM's internet and resetting
it (`qnx/README.md` has the details).

## Other ways to get a phone's sensors

- [PhoneHAT](https://github.com/samarthkumble/phonehat), also at this hackathon, makes the phone's motion look like
  an I2C sensor chip to QNX, with air drums and a codelab. BYOD is the whole microcontroller, output as
  well as input: QNX writes to the phone's screen, buzzer, torch and speaker and reads its buttons, and BYOD pairs
  phones by QR code, takes several at once and reports dropouts.
- Ghostboard, at this hackathon too, simulates a Raspberry Pi's hardware so QNX's samples run with no Raspberry Pi. Its
  numbers are made up, and BYOD's come from a real phone in a real hand.
- Arduino Cloud's IoT Remote app can send a phone's sensors to Arduino's cloud, for its dashboards and other
  Arduino devices. Nothing there reaches a program on QNX.

## Run it

- QNX version: QNX 8.0, from QNX SDP 8.0.6 (free for learning and hobby use with QNX Everywhere)
- Target: an x86_64 QNX virtual machine in VirtualBox on Windows, made with `mkqnximage --type=vbox`
- Toolchain: `qcc` from QNX SDP 8.0 (`-Vgcc_ntox86_64`), through `qnx\build.bat`

The quick way uses our site, so you only need QNX and a phone. Our codelab goes through every step from a bare
Windows PC; these are the short version.

1. Make the QNX virtual machine and give it internet and CA certificates: `qnx/README.md`, "Set up once".
2. Build everything for QNX, from a `cmd` window in this repo: `qnx\build.bat`. It puts byodd and the examples in
   `qnx\out\`.
3. Copy byodd over and start it against our site:

   ```
   scp -i %USERPROFILE%\qnx-vm\local\byod_key qnx\out\byodd root@<vm ip>:/data/byod/
   ssh -i %USERPROFILE%\qnx-vm\local\byod_key root@<vm ip>
   chmod +x /data/byod/byodd
   /data/byod/byodd wss://byod-va9q.onrender.com &
   cat /dev/phone/pair
   ```

4. Scan the QR with your phone, then try `cat /dev/phone/1/tilt` and `echo 300 > /dev/phone/1/buzz`.

<details><summary>Run the site and relay yourself</summary>

With Node 24:

```
npm install
npm test           # the relay's own checks, and every number in this README against the code
npm run build
npm start          # the site and relay on port 3000
```

Then point byodd at your PC (the VM sees it at 192.168.56.1): `/data/byod/byodd ws://192.168.56.1:3000`. A phone
only gives a web page its motion sensors over HTTPS, so for phones put the site behind HTTPS (or use ours).

</details>

<details><summary>Check byodd on your QNX</summary>

`qnx/selftest.c` checks byodd on a real QNX against a scripted phone: the phone reads live, tilt reads, `select()`
wakes on a new sample, a tap shows on `buttons`, a write from user 100 is refused until granted `byod/write`, and a
phone that goes quiet reads "Host is down" within the timeout. Copy `qnx\out\selftest` to `/data/byod/` like
byodd, start byodd, then on the PC:

```
node scripts/selftest-phone.mjs <the code byodd shows>
```

and as soon as it says which phone it is, on QNX: `/data/byod/selftest 1`. Our run is in
[docs/selftest.txt](docs/selftest.txt): all <!--claim:selftest_checks-->8<!--/claim--> checks passed.

</details>

## Credits

Built by Peter Ma for the [QNX Global Hackathon 2026](https://qnx.devpost.com/). The QR code generators are
Project Nayuki's (MIT), and every font and asset is listed in [CREDITS.md](CREDITS.md). Licence: [MIT](LICENSE).

We used AI tools: Claude Code (Anthropic's Claude) helped write the code and the words, and Gemini (Nano Banana)
made the first picture the favicon was drawn from.
