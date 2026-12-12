# The QNX side

C for QNX 8.0 (SDP 8.0.6, `qcc`, x86_64), run on a QNX virtual machine in VirtualBox on Windows. On Windows,
`mkqnximage` makes VirtualBox and VMware images; its QEMU images need an Ubuntu host.

## Set up once

1. Install QNX SDP 8.0 with QNX Software Center (free licence from QNX Everywhere). It lands in `%USERPROFILE%\qnx800`.
2. Install VirtualBox (`winget install Oracle.VirtualBox`).
3. Make a key with no passphrase for the VM, then build and boot the image, from a `cmd` window:

```
call %USERPROFILE%\qnx800\qnxsdp-env.bat
set PATH=%PATH%;C:\Program Files\Oracle\VirtualBox
mkdir %USERPROFILE%\qnx-vm\local\misc_files
cd /d %USERPROFILE%\qnx-vm
ssh-keygen -q -t ed25519 -N "" -f local\byod_key
copy local\byod_key.pub local\misc_files\root_key.pub
mkqnximage --type=vbox --hostname=byod --ssh-ident=local/misc_files/root_key.pub --run=-h --force
mkqnximage --getip
```

The key path must be relative and the key must have no passphrase, or root login over ssh is refused. `--force`
lets `mkqnximage` build in a folder that already holds the key. After
changing an option, rebuild with `--clean` (`--build` reuses old files). To stop the VM:
`VBoxManage controlvm byod poweroff`.

4. Give the VM internet (it starts with only a network to the PC), with the VM off, then start it again:

```
VBoxManage modifyvm byod --nic2 nat --nictype2 virtio
VBoxManage startvm byod --type headless
```

5. The image has no CA certificates, so copy a bundle for wss (Git for Windows ships one):

```
ssh -i local\byod_key root@<ip> mkdir -p /data/byod
scp -i local\byod_key "C:\Program Files\Git\mingw64\etc\ssl\certs\ca-bundle.crt" root@<ip>:/data/byod/ca.pem
```

## Build and run

```
qnx\build.bat
scp -i %USERPROFILE%\qnx-vm\local\byod_key qnx\out\hello root@<ip>:/tmp/
ssh -i %USERPROFILE%\qnx-vm\local\byod_key root@<ip> "chmod +x /tmp/hello && /tmp/hello"
```

It prints `hello from QNX 8.0.0 on x86pc`.

## Reach the relay

`ws.c` is a small WebSocket client: `ws://`, or `wss://` over QNX's OpenSSL 3 with the certificate and host checked
against `/data/byod/ca.pem` (or `$BYOD_CA`). `wstest` tries it. With `npm start` running on the PC:

```
scp -i %USERPROFILE%\qnx-vm\local\byod_key qnx\out\wstest root@<ip>:/data/byod/
ssh -i %USERPROFILE%\qnx-vm\local\byod_key root@<ip>
chmod +x /data/byod/wstest
/data/byod/wstest "ws://192.168.56.1:3000/ws?role=board"
/data/byod/wstest wss://echo.websocket.org/ "hello from QNX"
```

The first prints the board's code and phone link, and writes "hello from QNX" on any phone that joins with it. The
second prints the echo.

## Keep it running (our demo QNX)

`run.sh` keeps byodd running as the site's demo QNX, and starts a fresh one whenever it stops. The fresh one keeps
the same code (`-k code` saves it in `/data/byod/code` and asks the relay for it back), so phones that were joined
rejoin by themselves and the site's QR stays the same, even after the site itself redeploys.
byodd stops by itself when the relay drops, or when 20 seconds pass with no answer to its heartbeat: a QNX timer
sends a pulse into byodd's own message loop every 5 seconds, and each pulse sends the relay a heartbeat. The relay
drops a QNX whose heartbeat stops, so the site never says "live" for a QNX that's gone.

```
scp -i %USERPROFILE%\qnx-vm\local\byod_key qnx\out\byodd qnx\run.sh root@<ip>:/data/byod/
ssh -i %USERPROFILE%\qnx-vm\local\byod_key root@<ip> chmod +x /data/byod/byodd /data/byod/run.sh
```

To start it at every boot, add this line to `local\snippets\post_start.custom` before building the image (or to
`/system/etc/startup/post_startup.sh`, before its `exit 0`, on a running VM):

```
/data/byod/run.sh &
```

`/data/byod/restarts.log` says when and why byodd stopped. Checked on 12 Dec: with the VM's internet cut, the site
went off within 20 seconds and was live again about 10 seconds after the internet came back; after a reset of the
VM the site had a new code within 20 seconds.

## Hardware 101

Four beginner programs in `examples/`, built on `byod.h` (one header, nothing to link): `blink` (the torch),
`button` (counts taps on a to d and shows the count on the phone), `tilt_alarm` (buzzes past 30 degrees; a second
number sets the limit) and `buzzer` (a scale on the speaker). A fifth, `watch`, follows several phones at once
(`watch 1 2`): it arms `ionotify()` on each phone's status file and sleeps in `MsgReceivePulse()` until byodd's pulse
says one went gone or came back. Three more for play: `keys` (a to d play four notes), `theremin` (tip the phone
and it plays a tune, higher the further you tip it) and `answer` (shake the phone for a yes or no answer on its
screen). The playground runs six of them on our QNX for your phone (all but `tilt_alarm` and `watch`): byodd starts one with
`posix_spawn()` in its own process group at priority 10, one per phone, and stops it when you press it again or the
phone leaves. `build.bat` builds them with the rest. Each takes the
phone's number, 1 if left out. Copy them over and run one while a phone is joined:

```
ssh -i %USERPROFILE%\qnx-vm\local\byod_key root@<ip> mkdir -p /data/byod/hw101
scp -i %USERPROFILE%\qnx-vm\local\byod_key qnx\out\blink qnx\out\button qnx\out\tilt_alarm qnx\out\buzzer qnx\out\keys qnx\out\theremin qnx\out\answer qnx\out\watch root@<ip>:/data/byod/hw101/
ssh -i %USERPROFILE%\qnx-vm\local\byod_key root@<ip>
chmod +x /data/byod/hw101/*
/data/byod/hw101/tilt_alarm 1
```

When the phone locks or leaves, each prints `phone 1 is gone, waiting for it` and carries on once it's back. Stop
one with Ctrl-C (`blink` switches the torch off first). Checked on 12 Dec against a scripted phone (every write
arrived) and our own Pixel (the taps were counted, and every tip past 30 degrees buzzed).

Run as root, they can write to the phone. A program run as another user can still read, but its writes get "Operation
not permitted" unless it has byodd's custom ability `byod/write`:

```
on -u 100 -A nonroot,allow,able=byod/write /data/byod/hw101/blink 1
```
