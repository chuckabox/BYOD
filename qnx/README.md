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
mkqnximage --type=vbox --hostname=byod --ssh-ident=local/misc_files/root_key.pub --run=-h
mkqnximage --getip
```

The key path must be relative and the key must have no passphrase, or root login over ssh is refused. After
changing an option, rebuild with `--clean` (`--build` reuses old files). To stop the VM:
`VBoxManage controlvm byod poweroff`.

## Build and run

```
qnx\build.bat
scp -i %USERPROFILE%\qnx-vm\local\byod_key qnx\out\hello root@<ip>:/tmp/
ssh -i %USERPROFILE%\qnx-vm\local\byod_key root@<ip> /tmp/hello
```

It prints `hello from QNX 8.0.0 on x86pc`.
