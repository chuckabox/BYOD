id: byod-hardware-101
title: Hardware 101 on QNX 8.0, with your phone as the microcontroller
summary: Blink an LED, read a button, build a tilt alarm and play a buzzer on QNX 8.0, with the phone in your pocket as the hardware, so there's no microcontroller to buy and nothing to wire.
categories: Getting Started, Camera & Sensors
tags: beginner
platforms: VirtualBox
published: 2026-12-12
featured: false
status: published
authors: The BYOD team
feedback_link: https://github.com/chuckabox/QNX-Hackathon/issues

# Hardware 101 on QNX 8.0, with your phone as the microcontroller

## Overview
Duration: 2:00

The first programs people write on a new microcontroller are nearly always the same four: blink an LED, read a button, react
to a sensor and beep a buzzer. In this codelab you write all four on QNX 8.0, with no microcontroller at all. Your phone stands
in for one. Its torch is the LED, four keys on its screen are the buttons, its motion sensor is the tilt sensor and
its speaker is the buzzer.

It works through BYOD, whose QNX side is a small program called `byodd` that runs on your QNX. Once your phone has
paired, `byodd` shows it as plain files, so `cat /dev/phone/1/tilt` reads the tilt and `echo 1 > /dev/phone/1/torch` turns the torch
on. Every step works from the shell first, and then as a short C program.

![How your phone reaches QNX: the phone's web page, our site's relay, then byodd on QNX 8.0](../public/story/09_how-it-works.jpg)

### What you'll need

- A Windows 10 or 11 PC. We wrote and tested this on Windows 11 with VirtualBox. On Linux, QNX's own QEMU codelabs
  get you a QNX target, and you can pick this one up at "Get BYOD and build it".
- A phone with a web browser. Android Chrome does everything. An iPhone works too, but Safari can't vibrate or
  reach the torch, so it plays a short tone for a buzz and lights its screen for the torch.
- A free QNX licence for non-commercial use.
- The internet, on the PC and the phone. Your QNX and your phone find each other through our relay at
  `byod-va9q.onrender.com`. It only passes messages between a QNX and the phones that joined its code, and keeps
  nothing.

### What you'll learn

- How QNX makes a device look like files (a resource manager), and how to use one from the shell and from C.
- How to write a program that notices when its device drops out, and sleeps until it comes back (with no
  checking over and over).

## See it first, in a minute
Duration: 1:00

Before you install anything, you can watch these programs run on our QNX. Open
[the playground](https://byod-va9q.onrender.com/play) on a computer, scan its code with your phone and tap **join as a
microcontroller**. Your phone is drawn big, with each part labelled with the QNX file it became.

Under the phone are keys that run small C programs for your phone, three of them this codelab's own: **lighthouse**
(blink), **tally counter** (button) and **do re mi** (buzzer). Press one and watch your phone (the same key then stops
it). Our QNX runs on our own PC, which isn't on all the time; while it's off, a backup in our web server answers the
same way and the page says "connected" instead of naming QNX. Your own QNX, from the next step on, is always the real
thing.

![A real phone live on our QNX: tap a on the phone and a lights up in the playground](../public/story/12_real-phone.jpg)

The rest of this codelab sets up the same thing on your own QNX, so you can write the programs yourself.

## Get QNX 8.0 and the tools
Duration: 15:00

1. Get the free licence and install QNX SDP 8.0 with QNX Software Center, as in QNX's codelab
   [How to get a free non-commercial QNX licence](https://qnx.github.io/codelabs/get-non-commercial-qnx-license/).
   This codelab assumes the default folder, `%USERPROFILE%\qnx800`.
2. Install VirtualBox and Git for Windows. In a `cmd` window:

```
winget install Oracle.VirtualBox
winget install Git.Git
```

Close that window once both have installed, so the next one picks up the new paths.

## Make a QNX virtual machine
Duration: 10:00

QNX's `mkqnximage` builds a QNX image that's ready to boot. On Windows it makes VirtualBox images (its QEMU images
need an Ubuntu host). Open a new `cmd` window and keep it open for the rest of the codelab. First a key for logging in
to the VM, then the image:

```
call %USERPROFILE%\qnx800\qnxsdp-env.bat
set PATH=%PATH%;C:\Program Files\Oracle\VirtualBox
mkdir %USERPROFILE%\qnx-vm\local\misc_files
cd /d %USERPROFILE%\qnx-vm
ssh-keygen -q -t ed25519 -N "" -f local\vm_key
copy local\vm_key.pub local\misc_files\root_key.pub
mkqnximage --type=vbox --hostname=byod --ssh-ident=local/misc_files/root_key.pub --run=-h --force
```

The key has no passphrase and its path is relative on purpose: with either one different, the VM refuses root's login.
`--force` is there because the folder already holds the key, and `mkqnximage` won't build in a folder that isn't
empty without it. Building takes a few minutes.

The VM starts with a network to your PC only. Give it the internet too: turn it off, add a second network card, and
start it again with no window:

```
VBoxManage controlvm byod poweroff
VBoxManage modifyvm byod --nic2 nat --nictype2 virtio
VBoxManage startvm byod --type headless
mkqnximage --getip
```

The last line prints the VM's address, something like `192.168.56.101`. Use it wherever you see `<ip>` below. It can
change each time the VM boots, so run `mkqnximage --getip` again after a restart.

Windows' own `ssh` and `scp` fail against this VM with "Corrupted MAC on input" unless they use a different
message check. These lines add it to your ssh settings, for VirtualBox VMs only (if the first says the folder exists,
that's fine):

```
mkdir %USERPROFILE%\.ssh
echo Host 192.168.56.*>> %USERPROFILE%\.ssh\config
echo   MACs hmac-sha2-256-etm@openssh.com>> %USERPROFILE%\.ssh\config
ssh -i local\vm_key root@<ip> uname -a
```

Answer `yes` the first time it asks about the VM's key. You should see a line starting `QNX byod 8.0.0`.

## Get BYOD and build it
Duration: 5:00

Get BYOD's source and build it with QNX's compiler, `qcc`. `build.bat` builds `byodd` and the four Hardware 101
programs for the VM's x86_64 processor:

```
git clone https://github.com/chuckabox/QNX-Hackathon.git %USERPROFILE%\byod
%USERPROFILE%\byod\qnx\build.bat
```

It ends with `built qnx\out\hello qnx\out\wstest qnx\out\byodd and the Hardware 101 programs`.

Now copy them to the VM. The QNX image has no list of trusted certificates, and `byodd` needs one to check the relay's
secure connection, so copy Git's along too:

```
ssh -i local\vm_key root@<ip> mkdir -p /data/byod
cd /d %USERPROFILE%\byod\qnx\out
scp -i %USERPROFILE%\qnx-vm\local\vm_key byodd blink button tilt_alarm buzzer watch root@<ip>:/data/byod/
scp -i %USERPROFILE%\qnx-vm\local\vm_key "C:\Program Files\Git\mingw64\etc\ssl\certs\ca-bundle.crt" root@<ip>:/data/byod/ca.pem
cd /d %USERPROFILE%\qnx-vm
```

## Pair your phone
Duration: 3:00

Log in to the VM, let the copied programs run (they arrive without the permission to run), and start `byodd`:

```
ssh -i local\vm_key root@<ip>
cd /data/byod
chmod +x byodd blink button tilt_alarm buzzer watch
./byodd wss://byod-va9q.onrender.com &
```

`byodd` joins the relay and prints a QR code, a four-letter code and a link:

```
code KJJZ
scan it, or open https://byod-va9q.onrender.com/j/KJJZ on a phone
```

Scan the QR code with your phone's camera (or type the link into its browser) and tap **join as a microcontroller**. Android
asks to use the camera: that's only to switch the torch on and off, and no picture is taken. The phone then says
**connected to QNX. you're phone 1.**, and on QNX `byodd` prints:

```
phone 1 joined
phone 1 is live
```

![QNX draws its own QR code in the shell, and the phone that scans it joins as phone 1](../public/story/03_join.jpg)

Keep the phone's page open and its screen on for the rest of the codelab. If the QR code comes out as a mess of
symbols, your terminal can't draw it: use the link instead.

If `byodd` ever prints `byodd: lost the relay` (our site restarted, or the internet dropped), it has stopped.
Start it again with the same `./byodd` line, then scan the new code.

## Talk to your phone from the shell
Duration: 5:00

Your phone is now a folder of files. Have a look:

```
ls /dev/phone/1
```

```
buttons  buzz  motion  screen  sound  status  tilt  torch
```

The first four you read. Try each one, tilting the phone or holding a key on its screen between reads:

```
cat /dev/phone/1/status
cat /dev/phone/1/tilt
cat /dev/phone/1/motion
cat /dev/phone/1/buttons
```

```
live
10.0 5.0
0.00 9.80 0.50
none down
```

`status` says `live` or `gone`. `tilt` is two angles in degrees: forward and back, then side to side. `motion` is the
acceleration on three axes in m/s², gravity included (lying flat, about 9.8 points down through the screen).
`buttons` says which of the keys a to d are held, like `a c down`.

The other four you write. Each of these makes something happen on the phone:

```
echo 300 > /dev/phone/1/buzz
echo "hello from QNX" > /dev/phone/1/screen
echo 1 > /dev/phone/1/torch
echo 0 > /dev/phone/1/torch
echo 440 500 > /dev/phone/1/sound
```

That's a 300 ms buzz, a line of text on the phone's screen, the torch on and off, and a 440 Hz tone for half a
second.

![Two lines of QNX shell write hello from QNX to the phone's screen and switch its torch on](../public/story/01_writes.jpg)

Nothing here is special to BYOD: `cat` and `echo` don't know there's a phone. On QNX, a program like `byodd` can
take charge of a path and answer the reads and writes to it itself. QNX calls such a program a resource manager, and
it's how real drivers on QNX work too.

## Blink an LED
Duration: 5:00

This is the first program people write on any microcontroller. The torch is the LED, and `blink` switches it on and off every half second:

```
./blink
```

![Our phone's torch, switched on by QNX, with the playground's drawing of it lit too](../public/codelab/torch.mp4)

Press Ctrl-C to stop (it switches the torch off first). Here's the main loop of `blink.c`:

```c
#include "../byod.h"

for (int on = 1; !stop; on = !on) {
    if (byod_torch(phone, on)) {
        if (errno != EHOSTDOWN) { perror("blink: torch"); return 1; }
        printf("phone %d is gone, waiting for it\n", phone);
        if (byod_wait(phone)) { perror("blink"); return 1; }
        printf("phone %d is back\n", phone);
        continue;
    }
    usleep(500 * 1000);
}
```

`byod.h` is BYOD's C helper. It's one header with nothing to link, and each call opens one of the phone's files,
writes a line and closes it, which is what `echo` does. `byod_torch(phone, 1)` writes `1` to `/dev/phone/1/torch`.

The other half of the loop is for when the phone drops out. A write to a phone that has locked or lost signal fails
with `EHOSTDOWN` ("Host is down"), and `byod_wait()` sleeps until it's back. The last step comes back to this.

The same program in the shell:

```
while true; do echo 1 > /dev/phone/1/torch; sleep 0.5; echo 0 > /dev/phone/1/torch; sleep 0.5; done
```

## Read a button
Duration: 5:00

`button` counts how many times you press each of the keys a to d, and shows the count on the phone's own screen:

```
./button
```

Tap a few keys. QNX prints each press, and the phone's screen shows the same line:

```
a pressed 1 time
a pressed 2 times
c pressed 1 time
```

![A tap on a real phone, read by QNX and lit on the playground's drawing](../public/codelab/tap.mp4)

It reads `/dev/phone/1/buttons` five times a second with `byod_buttons()`, which gives back one bit per key. A quick
tap between two reads still counts: `byodd` keeps a tap as "down" for your program's next read (each program sees every tap). To count presses, not how long a key
is held, `button.c` keeps the last read and counts a key only when it goes from up to down:

```c
int down = byod_buttons(phone);
for (int i = 0; i < 4; i++) {
    if (!(down & ~was & (1 << i))) continue; // only a new press, not a key held down
    count[i]++;
    ...
}
was = down;
```

In the shell, to watch the keys:

```
while true; do cat /dev/phone/1/buttons; sleep 0.2; done
```

## A tilt alarm
Duration: 5:00

Tip the phone past 30 degrees any way and it buzzes, and its screen says `tilted!` with the two angles. Level it and the
screen says `level`:

```
./tilt_alarm
```

![Tip the phone and QNX's tilt numbers follow it, here on the playground's drawing](../public/codelab/tilt.mp4)

A second number changes how far counts as tipped, so `./tilt_alarm 1 15` is more touchy. The check in
`tilt_alarm.c` is the two angles from `byod_tilt()` against the limit:

```c
double beta, gamma;
byod_tilt(phone, &beta, &gamma);
int tipped = fabs(beta) > limit || fabs(gamma) > limit;
if (tipped) byod_buzz(phone, 300);
```

It only writes to the screen when the answer changes, so the phone isn't sent the same line five times a second.

## A buzzer
Duration: 2:00

A first microcontroller project plays notes on a piezo buzzer. `buzzer` plays a scale from middle C up an octave and back on the
phone's speaker, then gives one short buzz to say it's done:

```
./buzzer
```

Each note is one write of a pitch and a length, `byod_sound(phone, 262, 250)` for middle C, the same as
`echo 262 250 > /dev/phone/1/sound`:

```
for hz in 262 294 330 349 392 440 494 523; do echo $hz 250 > /dev/phone/1/sound; sleep 0.3; done
```

## When the phone drops out
Duration: 5:00

Real hardware comes loose, and a phone locks its screen. A program that keeps reading the last numbers it got would
carry on as if nothing happened, so `byodd` never hands out old numbers. Start `blink` again, then lock your phone:

```
./blink
```

Within about a second and a half:

```
phone 1 is gone, waiting for it
```

Unlock the phone and go back to its page. It rejoins as phone 1, and `blink` carries on:

```
phone 1 is back
```

While the phone was locked, every one of its files said so. Try it from the shell with the phone locked:

```
cat /dev/phone/1/status
cat /dev/phone/1/tilt
```

```
gone
cat: /dev/phone/1/tilt: Host is down
```

![A locked phone: its status file says gone and its tilt file answers Host is down](../public/story/06_lock.jpg)

`byod_wait()` doesn't check over and over while it waits. It opens the `status` file and calls `select()` on it,
which sleeps until `byodd` says the file has changed:

```c
fd_set ready;
FD_ZERO(&ready);
FD_SET(fd, &ready);
select(fd + 1, &ready, NULL, NULL, NULL);
```

`byodd` handles that request in its resource manager, and wakes the program when the phone comes back. QNX also
has `ionotify()`, which sends a pulse (a small message) instead. `watch` uses it to follow several phones at once.
Ask a friend to scan the same QR code and join as phone 2, start `watch`, and have them lock their phone for a few
seconds:

```
./watch 1 2
```

```
   0.0 s  phone 1 is live
   0.0 s  phone 2 is live
   3.8 s  phone 2 is gone
   7.9 s  phone 2 is live
```

Phone 1 never shows up again, because nothing happened to it.

## When something goes wrong
Duration: 3:00

Each of these caught us out at least once, so here's what each one means and the fix.

- If `ssh` says "Corrupted MAC on input", Windows' own ssh is missing the setting from "Make a QNX virtual machine".
  Run its three `echo` lines again.
- If `ssh` says "Permission denied (publickey)", the VM didn't take your key. The key needs no passphrase (`-N ""`)
  and `mkqnximage` needs its relative path, `local/misc_files/root_key.pub`. Make the key again and rebuild the image.
- If `mkqnximage` won't build because the folder isn't empty, add `--force`. The folder holds your key, so it's never
  empty.
- If `ssh` can't reach the VM after a restart, its address changed. Run `mkqnximage --getip` again.
- If `byodd` can't connect to the relay, check the VM has the internet (the second network card) and that
  `/data/byod/ca.pem` is there. Without it, `byodd` can't check the relay's secure connection.
- If `byodd` prints `byodd: lost the relay`, it has stopped. Start it again and scan the new code.
- If a phone's files answer "Host is down", the phone is locked or its page is closed. Unlock it and go back to the
  page, and it rejoins as the same phone.
- If a write fails with "Operation not permitted", your program isn't root and hasn't got the `byod/write` ability
  (the next step shows how to give it).
- If an iPhone's tilt never changes, Safari was refused the motion sensors. Reload the page and tap Allow when it asks.

## Where to go next
Duration: 2:00

You've written the four programs people write first on a microcontroller, on QNX 8.0, from the shell and in C, with
your phone in its place. Some things to try next:

- Mix them: a tilt alarm that blinks the torch while the phone is tipped, or a button that plays a note.
- Let a program that isn't root use the phone. Anyone can read a phone's files, but only root, or a program given
  `byodd`'s own QNX permission `byod/write`, can write to them:
  `on -u 100 -A nonroot,allow,able=byod/write ./blink`.
- Read `byodd.c` in the BYOD repo to see a resource manager from the inside. Its README's "Where QNX shows" section
  lists each QNX feature it uses, with the function to look at.

### A challenge

Write a tilt alarm in the shell that flashes the torch while the phone is tipped past 30 degrees either way. Try it
before you open the answer.

<details>
<summary>Show the answer</summary>

```
while true; do
  set -- $(cat /dev/phone/1/tilt)
  b=${1%.*}; g=${2%.*}
  if [ ${b#-} -gt 30 ] || [ ${g#-} -gt 30 ]; then
    echo 1 > /dev/phone/1/torch; sleep 0.25; echo 0 > /dev/phone/1/torch
  fi
  sleep 0.25
done
```

`${1%.*}` drops the decimals, since the shell only compares whole numbers, and `${b#-}` drops a minus sign, so
tipping either way counts.

</details>

When you're done, stop `byodd` and the VM:

```
slay byodd
exit
VBoxManage controlvm byod poweroff
```
