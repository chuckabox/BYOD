// PLAN piece 2: proves the toolchain and the QEMU target. Prints the OS it runs on.
#include <stdio.h>
#include <sys/utsname.h>

int main(void) {
    struct utsname u;
    if (uname(&u) == 0) printf("hello from %s %s on %s\n", u.sysname, u.release, u.machine);
    else puts("hello from QNX");
    return 0;
}
