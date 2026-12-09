import { IncomingMessage, ServerResponse, createServer } from "node:http";
import { isRecord } from "../shared/guards.js";
import { ok } from "node:assert/strict";
import { onTestFinished } from "vitest";
import { once } from "node:events";
import { text } from "node:stream/consumers";

// A server on this machine that stands in for the GitHub API, for the tests
// that send real requests.

/** What a request looked like when it reached the server. */
interface Received {
  readonly body: string;
  readonly headers: IncomingMessage["headers"];
  readonly method: string | undefined;
  readonly path: string | undefined;
}

interface LocalGitHub {
  /** Waits for the next request and gives it this answer. */
  readonly answerNext: (
    status: number,
    answer: string,
    headers?: Readonly<Record<string, string>>,
  ) => Promise<Received>;
  /** The address to send requests to. */
  readonly url: string;
}

const LOOPBACK = "127.0.0.1";

/**
 * Starts the server on a free port. It stops when the test ends.
 * @returns The server.
 */
const startLocalGitHub = async (): Promise<LocalGitHub> => {
  const server = createServer();
  server.listen(0, LOOPBACK);
  await once(server, "listening");
  onTestFinished(() => {
    server.close();
  });
  const address = server.address();
  ok(isRecord(address));
  const answerNext = async (
    status: number,
    answer: string,
    headers: Readonly<Record<string, string>> = {},
  ): Promise<Received> => {
    const event: readonly unknown[] = await once(server, "request");
    const [request, response] = event;
    ok(request instanceof IncomingMessage);
    ok(response instanceof ServerResponse);
    const body = await text(request);
    // Without a connection that is kept open, the server stops at once.
    response.writeHead(status, { ...headers, connection: "close" }).end(answer);
    return {
      body,
      headers: request.headers,
      method: request.method,
      path: request.url,
    };
  };
  return {
    answerNext,
    url: `http://${LOOPBACK}:${String(address.port)}`,
  };
};

/**
 * Gives an address on this machine that nothing listens at: the one of a
 * server that has stopped.
 * @returns The address.
 */
const addressOfNothing = async (): Promise<string> => {
  const server = createServer();
  server.listen(0, LOOPBACK);
  await once(server, "listening");
  const address = server.address();
  ok(isRecord(address));
  server.close();
  await once(server, "close");
  return `http://${LOOPBACK}:${String(address.port)}`;
};

export { addressOfNothing, startLocalGitHub };
export type { LocalGitHub, Received };
