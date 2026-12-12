# BYOD on QNX: one real session

Everything below is real output from our QNX 8.0 virtual machine on 12 Dec 2026, over ssh, with byodd joined to
our live site. The phones are two scripted phones (`scripts/selftest-phone.mjs` is the same idea): phone 1 stays,
and phone 2 stops sending partway through, the way a locked phone does. Our checks against Peter's own Pixel are in
`qnx/README.md`.

![The QNX console in VirtualBox, typed live: uname, pidin showing byodd, the files of phone 1, its tilt, the torch switched on, and blink run as user 100 refused with Operation not permitted](../submission/shots/qnx-console.png)

The same commands typed into the VM's own console. Here `pidin` shows byodd at `10r`: it had just handled a message,
which QNX runs at the sender's priority. Between messages it's back at `20r`, as in the ssh run below.

## It's QNX 8.0, and byodd is one thread

```
# uname -a
QNX byod 8.0.0 2026/10/30-09:10:05EDT x86pc x86_64
# pidin -p byodd | head -2
     pid tid name                         prio STATE          Blocked
21684226   1 ./byodd                       20r RECEIVE        1
```

One thread (`tid 1`), at round-robin priority 20, waiting in `RECEIVE` for the next message or pulse.

## A phone is ordinary files

```
# ls /dev/phone/1
buttons
buzz
motion
screen
sound
status
tilt
torch
# cat /dev/phone/1/status
live
# cat /dev/phone/1/tilt
14.6 -4.2
# cat /dev/phone/1/motion
0.10 9.70 1.20
```

## Who may write is a QNX ability

```
# on -u 100 /data/byod/hw101/blink 1
blink: torch: Operation not permitted
# on -u 100 -A nonroot,allow,able=byod/write /data/byod/hw101/blink 1   (stopped after 2 s)
```

The second one blinked: phone 1 got six torch writes in those 2 seconds (on, off, on, off, on, off), as the
scripted phone logged them:

```
QNX wrote {"t":"torch","phone":"1","on":true}
QNX wrote {"t":"torch","phone":"1","on":false}
```

## A program sleeps until a phone changes, and a quiet phone is gone

`watch` asks byodd with `ionotify()` for a pulse when a status changes, and sleeps until one comes. Phone 2 stopped
sending partway through:

```
# /data/byod/hw101/watch 1 2   (phone 2 goes quiet, as a locked phone does)
   0.0 s  phone 1 is live
   0.0 s  phone 2 is live
   7.7 s  phone 2 is gone
# cat /dev/phone/2/tilt
cat: /dev/phone/2/tilt: Host is down
# cat /dev/phone/2/status
gone
# cat /dev/phone/1/status
live
```

Phone 1 carried on. How long after the last sample "gone" comes, and `select()` waking on a new sample, are measured
in our self-check, [docs/selftest.txt](selftest.txt).
