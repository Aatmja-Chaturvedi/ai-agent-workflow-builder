import { EventEmitter } from 'events';

class RunEventEmitter extends EventEmitter {
  private static instance: RunEventEmitter;

  private constructor() {
    super();
    // Max listeners set to high to avoid leaks warning in development
    this.setMaxListeners(100);
  }

  public static getInstance(): RunEventEmitter {
    if (!RunEventEmitter.instance) {
      RunEventEmitter.instance = new RunEventEmitter();
    }
    return RunEventEmitter.instance;
  }

  public emitUpdate(runId: string) {
    this.emit(`run-updated:${runId}`, runId);
  }

  public onUpdate(runId: string, listener: (runId: string) => void) {
    this.on(`run-updated:${runId}`, listener);
  }

  public offUpdate(runId: string, listener: (runId: string) => void) {
    this.off(`run-updated:${runId}`, listener);
  }
}

export const runEvents = RunEventEmitter.getInstance();
