class RetryError extends Error {
  constructor(originalResult) {
    super("Retry condition met");
    this.name = "RetryError";
    this.originalResult = originalResult;
  }
}

/**
 * Universal retry utility for any function (sync or async)
 * 
 * @param {Function} fn - The function to retry (can be sync or async)
 * @param {Object} options - Configuration options
 * @param {number} options.retries - How many times to retry (default 3)
 * @param {number} options.delay - Base delay in ms between retries (default 1000)
 * @param {boolean} options.backoff - Whether to use exponential backoff (default false)
 * @param {Function} [options.onRetry] - Callback before each retry (err, attempt)
 * @param {Function} [options.shouldRetry] - Custom retry condition (err or result) => true/false
 */
async function retrify(fn, options = {}) {
  const {
    retries = 3,
    delay = 1000,
    backoff = false,
    onRetry = () => { },
    // default: retry only on errors, not on successful results
    shouldRetry = (resOrErr) => resOrErr instanceof Error,
  } = options;

  let attempt = 0;

  while (attempt <= retries) {
    try {
      const result = await Promise.resolve(fn());

      // If the result itself indicates retry (e.g., bad payload), wrap in RetryError to go to catch
      if (shouldRetry(result)) {
        throw new RetryError(result);
      }

      return result;
    } catch (err) {
      // Decide whether to retry: only if shouldRetry returns true for this error-like thing
      if (attempt === retries || !shouldRetry(err)) {
        // If it's our RetryError, expose the original result context if needed
        throw err;
      }

      onRetry(err, attempt + 1);

      const waitTime = backoff ? delay * 2 ** attempt : delay;
      await new Promise(res => setTimeout(res, waitTime));
      attempt++;
    }
  }
}

module.exports = retrify;
