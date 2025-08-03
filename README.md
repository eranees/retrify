# retrify

> A universal, lightweight retry utility for JavaScript/Node.js — works with sync/async functions, API calls, DB queries, file ops, etc. Supports backoff, custom retry conditions, and hooks.

[![npm version](https://img.shields.io/npm/v/retrify?style=flat-square)](https://www.npmjs.com/package/retrify)
[![license](https://img.shields.io/npm/l/retrify?style=flat-square)](LICENSE)
[![tests](https://img.shields.io/badge/tests-passing-brightgreen?style=flat-square)](#testing)

## Features

- Retry **any** function (sync or async)
- Configurable number of retries and delay
- Optional exponential backoff
- Customizable retry logic (`shouldRetry`)
- Hook on each retry (`onRetry`)
- Works for API calls, transient errors, and result-based conditions

## Installation

```bash
# from npm (after publishing)
npm install retrify

# or locally during development (from sibling folder)
npm install ../path/to/retrify
```

# Basic Usage

```javascript
const retrify = require("retrify");

// a function that may fail transiently
let tries = 0;
async function unstableTask() {
	tries++;
	if (tries < 3) throw new Error("temporary failure");
	return "done";
}

const result = await retrify(unstableTask, {
	retries: 5,
	delay: 500, // base delay in ms
	backoff: true, // exponential backoff: 500, 1000, 2000...
	onRetry: (err, attempt) => {
		console.log(`Retry #${attempt} because: ${err.message}`);
	},
});

console.log(result); // "done"
```

# Advanced: API Call Example (JSONPlaceholder)

```javascript
const fetch = require("node-fetch"); // use built-in fetch in Node 18+ by omitting this
const retrify = require("retrify");

/**
 * Helper that wraps fetch and signals retryable conditions.
 * Retries on 5xx or 429, fails fast on other 4xx.
 */
async function fetchPost(postId) {
	const raw = await fetch(`https://jsonplaceholder.typicode.com/posts/${postId}`);
	if (!raw.ok) {
		if (raw.status === 429 || (raw.status >= 500 && raw.status < 600)) {
			// signal to retrify: return a "bad" result that triggers retry
			return { ok: false, status: raw.status };
		}
		// unrecoverable error
		const e = new Error(`HTTP ${raw.status}`);
		e.status = raw.status;
		throw e;
	}
	// success path
	return raw.json();
}

async function getPostWithRetry(id) {
	return retrify(() => fetchPost(id), {
		retries: 4,
		delay: 500,
		backoff: true,
		onRetry: (errOrResult, attempt) => {
			if (errOrResult instanceof Error) {
				console.warn(`Attempt ${attempt} failed: ${errOrResult.message}`);
			} else if (errOrResult && errOrResult.status) {
				console.warn(`Attempt ${attempt} got retryable status: ${errOrResult.status}`);
			}
		},
		shouldRetry: (resOrErr) => {
			if (resOrErr instanceof Error) return true;
			// our helper returns { ok: false, status: ... } for 5xx/429
			return resOrErr && resOrErr.ok === false;
		},
	});
}

// execute
(async () => {
	try {
		const post = await getPostWithRetry(1);
		console.log("Fetched post:", post);
	} catch (err) {
		console.error("Failed after retries:", err.message);
	}
})();
```

```bash
node example.js
```

# Sync Function Example

```javascript
const retrify = require("retrify");

let counter = 0;
function sometimesFails() {
	counter++;
	if (counter < 2) throw new Error("nope");
	return "ok";
}

retrify(sometimesFails, { retries: 3, delay: 100 }).then(console.log); // "ok"
```

# Custom shouldRetry Use-Cases

- Retry only on specific error types:

  ```javascript
  await retrify(myFn, {
  	shouldRetry: (e) => e instanceof NetworkError, // custom  error class
  });
  ```

* Retry if result is semantically invalid:

```javascript
await retrify(() => fetchData(), {
	shouldRetry: (resOrErr) => {
		if (resOrErr instanceof Error) return true;
		return resOrErr && resOrErr.success === false;
	},
});
```

# Testing

You already have a test suite using Jest. Run:

```bash
npm install
npm test
```

# Best Practices

Only retry idempotent operations by default (GET, safe reads) unless you’re certain retries won’t cause side effects.
Use exponential backoff in high contention environments.
Log retries via onRetry for observability.
Cap total retry duration externally if needed (wrap retrify in a timeout).

# Contribution

PRs welcome. Suggested workflow:
Fork the repo.
Implement changes (add tests for new behavior).
Run npm test.
Open a pull request with a clear description.

# License

MIT © Anees Akbar
