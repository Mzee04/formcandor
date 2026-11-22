export const MODEL_REQUEST_TIMEOUT_MS = 60_000;

export class ModelRequestTimeoutError extends Error {
  constructor() {
    super(`Model request timed out after ${MODEL_REQUEST_TIMEOUT_MS / 1000} seconds.`);
    this.name = "ModelRequestTimeoutError";
  }
}

export async function withModelDeadline<T>(request: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new ModelRequestTimeoutError();
      reject(error);
      controller.abort(error);
    }, MODEL_REQUEST_TIMEOUT_MS);
  });

  try {
    // The deadline must settle even when the SDK or browser ignores cancellation.
    return await Promise.race([deadline, request(controller.signal)]);
  } finally {
    clearTimeout(timer);
  }
}
