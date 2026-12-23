/* Lets the agent stop a running Xcos simulation.
   Desktop Scilab's haltscicos() sets the simulator's own stop flag, but nothing can call it while the
   console is busy. This library handles one signal by waking its own thread, which sets the same flag. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <pthread.h>
#include <semaphore.h>
#include <signal.h>
#include <string.h>

#define HALT_SIGNAL (SIGRTMIN + 5)

static sem_t asked;
static void on_signal(int unused) { (void)unused; sem_post(&asked); }

static void *wait_for_halt(void *unused) {
    for (;;) {
        if (sem_wait(&asked) != 0) continue;
        int *flag = dlsym(RTLD_DEFAULT, "coshlt_");
        if (!flag) {
            void *lib = dlopen("libsciscicos.so.2026", RTLD_LAZY | RTLD_NOLOAD);
            if (lib) flag = dlsym(lib, "coshlt_");
        }
        if (flag) *flag = 1;
    }
    return unused;
}

__attribute__((constructor)) static void begin(void) {
    extern char *program_invocation_short_name;
    if (strcmp(program_invocation_short_name, "scilab-bin") != 0) return;
    pthread_t t; struct sigaction a;
    memset(&a, 0, sizeof a); a.sa_handler = on_signal; a.sa_flags = SA_RESTART;
    sem_init(&asked, 0, 0); sigaction(HALT_SIGNAL, &a, 0);
    pthread_create(&t, 0, wait_for_halt, 0); pthread_detach(t);
}
