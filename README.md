![BYOD: <what's on screen in this shot>](submission/shots/hero.png)

# BYOD

<One line: what it does and for whom.>

**Try it:** <live url> · **Video:** <YouTube link> · **Devpost:** <project link>

<What judges need to get in: no sign-up, just a phone to scan the code.>

## What it does

1. <What you do first, and what you see.>
2. <...>
3. <The demo moment: the part to try first.>

<What it doesn't do yet, in one honest line.>

## How it's built

<Two or three lines: the stack, and where the interesting part lives in the code.>

**The hard bit:** <the problem that took longest, and how we got past it.>

## Hardware 101

These are the four programs most people write on their first board, as plain QNX programs with your phone as the
board. Each is a short C file in `qnx/examples/`, and each also works as a one-line shell loop. We ran all four on our
QNX against a Pixel phone (12 Dec 2026).

1. Blink an LED (`qnx/examples/blink.c`): the phone's torch goes on and off every half second.
2. Read a button (`qnx/examples/button.c`): QNX counts your taps on a to d and shows the count on the phone's screen.
3. A tilt alarm (`qnx/examples/tilt_alarm.c`): tip the phone past 30 degrees and it buzzes until you level it.
4. A buzzer (`qnx/examples/buzzer.c`): a scale up and back down on the phone's speaker.

Our codelab, [Hardware 101 on QNX 8.0, with your phone as the board](docs/byod-hardware-101.md), goes through all
four from a bare Windows PC: QNX in VirtualBox, pairing the phone, the shell, then the C.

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

## Where QNX shows

byodd is a QNX resource manager: a program that answers the file system's messages itself. `/dev/phone/1/tilt` is a
file only because byodd answers for it. Everything here is in `qnx/byodd.c` unless it says otherwise.

- Who may write is a custom QNX ability. Anyone can read a phone, but making it buzz, show text, light its torch
  or beep needs root or the ability `byod/write`. byodd makes the ability at start with `procmgr_ability_create()`
  and asks the kernel on each write with `iofunc_client_info_able()` (`may_write()`). Anyone else gets "Operation
  not permitted". To let a program run as another user write, grant it with QNX's `on`:
  `on -u 100 -A nonroot,allow,able=byod/write ./blink`.
- Programs sleep until a phone changes. `io_notify()` takes `select()` and `ionotify()` requests on every
  phone file, and `changed()` wakes them with `iofunc_notify_trigger()`. Each open remembers the last change it read
  in our own OCB, the record QNX keeps for each open (`struct ocb`, made in `ocb_calloc()`), so `select()` says ready only when there's something new
  for that reader. `qnx/examples/watch.c` waits with `ionotify()` and pulses, and `byod_wait()` in `qnx/byod.h`
  with `select()`.
- Dropouts come from a QNX timer. A `timer_create()` timer sends a pulse every <!--claim:check_ms-->100<!--/claim--> ms into
  byodd's own message loop (`pulse_attach()`, `on_tick()`), and `check()` marks a phone gone once it has been
  silent for <!--claim:timeout_s-->1.5<!--/claim--> s (`-t` changes it).
- byodd runs on one thread with no locks. The relay's socket joins the same loop as the file messages through `select_attach()`
  (`on_relay()`), so a phone's new sample and a program's read never race.
- byodd's loop runs at a fixed priority: `main()` puts the loop at round-robin priority <!--claim:priority-->20<!--/claim--> with
  `pthread_setschedparam()`, above a normal program's 10, and the timer's pulse carries the same priority (`-P`
  changes it). `pidin` lists byodd as `20r`. A program's own read or write is still handled at that program's
  priority, as QNX does for every message.
- The phone files are ordinary QNX paths. `attach()` puts each path in QNX's namespace with `resmgr_attach()`, and `io_read()`
  and `io_write()` answer them. A `cat` or an `echo` in the shell is a message to byodd, which is why the
  one-liners above work with no library.

We tried the write rule on our QNX (12 Dec 2026): `blink` run as user 100 stopped with "Operation not permitted",
the same with `byod/write` granted blinked the torch, and root with the ability taken away (`on -A
root,deny,able=byod/write`) was refused too.

## Run it

```
npm install
npm run dev
npm test                  # checks every number in this README against the code
```

## Credits

Built by <the credited names from CLAUDE.md's Team table, not GitHub handles> for <hackathon> (<link>). Music, fonts and art are listed in `CREDITS.md`. Licence: <licence>.
