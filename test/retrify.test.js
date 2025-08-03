const retrify = require("../src/index");
const fetch = require("node-fetch");

jest.mock("node-fetch", () => jest.fn());

describe("retrify utility", () => {
  // bump per-test timeout in case of minor scheduling slippage
  jest.setTimeout(10000);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("should succeed immediately for sync function without retries", async () => {
    const fn = () => "ok";
    const result = await retrify(fn, { retries: 3, delay: 1 });
    expect(result).toBe("ok");
  });

  test("should retry on error and eventually succeed (with backoff)", async () => {
    let callCount = 0;
    const unstable = () => {
      callCount++;
      if (callCount < 3) throw new Error("transient");
      return "done";
    };

    const onRetry = jest.fn();
    const result = await retrify(unstable, {
      retries: 5,
      delay: 5, // small base delay to keep test fast
      backoff: true,
      onRetry,
    });

    expect(result).toBe("done");
    expect(callCount).toBe(3);
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry.mock.calls[0][1]).toBe(1);
    expect(onRetry.mock.calls[1][1]).toBe(2);
  });

  test("should not retry if shouldRetry returns false on error", async () => {
    let calls = 0;
    const fatal = () => {
      calls++;
      throw new Error("fatal");
    };

    await expect(
      retrify(fatal, {
        retries: 5,
        delay: 1,
        shouldRetry: (errOrRes) => {
          if (errOrRes instanceof Error) {
            return !errOrRes.message.includes("fatal");
          }
          return false;
        },
      })
    ).rejects.toThrow("fatal");

    expect(calls).toBe(1);
  });

  test("should retry based on result condition (e.g., bad response object)", async () => {
    let tries = 0;
    const fn = () => {
      tries++;
      if (tries < 3) return { ok: false, data: null };
      return { ok: true, data: "payload" };
    };

    const result = await retrify(fn, {
      retries: 5,
      delay: 1,
      shouldRetry: (resOrErr) => {
        if (resOrErr instanceof Error) return true;
        return resOrErr && resOrErr.ok === false;
      },
    });

    expect(result).toEqual({ ok: true, data: "payload" });
    expect(tries).toBe(3);
  });

  test("API call: retries on HTTP 500 and succeeds", async () => {
    const mockResponse500 = {
      ok: false,
      status: 500,
      json: async () => ({ error: "server" }),
    };
    const mockResponse200 = {
      ok: true,
      status: 200,
      json: async () => ({ user: "alice" }),
    };

    fetch
      .mockResolvedValueOnce(mockResponse500)
      .mockResolvedValueOnce(mockResponse500)
      .mockResolvedValueOnce(mockResponse200);

    const apiCall = () => fetch("https://api.example.com/user/1");

    const onRetry = jest.fn();

    const resultResponse = await retrify(apiCall, {
      retries: 4,
      delay: 1,
      backoff: false,
      onRetry,
      shouldRetry: (resOrErr) => {
        if (resOrErr instanceof Error) return true;
        return resOrErr && typeof resOrErr.status === "number" && resOrErr.status >= 500;
      },
    });

    expect(resultResponse.ok).toBe(true);
    const json = await resultResponse.json();
    expect(json).toEqual({ user: "alice" });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  test("should throw after exhausting retries", async () => {
    let cnt = 0;
    const alwaysFail = () => {
      cnt++;
      throw new Error("bad");
    };

    await expect(
      retrify(alwaysFail, {
        retries: 2,
        delay: 1,
        backoff: false,
      })
    ).rejects.toThrow("bad");
    expect(cnt).toBe(3);
  });
});
