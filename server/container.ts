// The one place that decides how a session is sealed off. Values come from section 6 of the design.
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';

export const IMAGE = process.env.SW_IMAGE ?? 'scilab-web-engine:2026.1.0';
export const RUNTIME = process.env.SW_RUNTIME ?? 'runsc';

export interface Limits { cpus: number; memoryMb: number; pids: number; runSeconds: number }
export const LIMITS: Limits = {
  cpus: Number(process.env.SW_CPUS ?? 1), memoryMb: Number(process.env.SW_MEMORY_MB ?? 2048),
  pids: 256, runSeconds: Number(process.env.SW_RUN_SECONDS ?? 300),
};

export function containerArgs(name: string, workDir: string, l: Limits = LIMITS): string[] {
  return ['run', '--rm', '-i', '--name', name, '--label', 'scilab-web=session',
    '--runtime', RUNTIME, '--network', 'none', '--hostname', 'session',
    '--cpus', String(l.cpus), '--memory', `${l.memoryMb}m`, '--memory-swap', `${l.memoryMb}m`,
    '--pids-limit', String(l.pids), '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--read-only', '--log-driver', 'none',
    '--tmpfs', '/tmp:exec,mode=1777,size=256m',
    '--tmpfs', '/run/sw:mode=0700,uid=10001,gid=10001,size=128m',
    '--tmpfs', '/home/user:exec,mode=0755,uid=10001,gid=10001,size=128m',
    '-v', `${workDir}:/home/user/work`,
    '-e', `SW_RUN_SECONDS=${l.runSeconds}`, IMAGE];
}

export function startContainer(name: string, workDir: string, l?: Limits): ChildProcessWithoutNullStreams {
  return spawn('docker', containerArgs(name, workDir, l), { stdio: ['pipe', 'pipe', 'pipe'] });
}

const docker = (...args: string[]) => new Promise<boolean>(done => execFile('docker', args, e => done(!e)));
/** Pausing stops the whole container, so an idle Scilab, which otherwise polls all the time, uses no processor. */
export const pauseContainer = (name: string) => docker('pause', name);
export const resumeContainer = (name: string) => docker('unpause', name);

export function removeContainer(name: string): Promise<void> {
  return new Promise(done => execFile('docker', ['rm', '-f', name], () => done()));
}
