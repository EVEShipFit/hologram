const USER_AGENT = "eveshipfit-hologram (+https://github.com/EVEShipFit/hologram)";

class StatusError extends Error {
  readonly status: number;

  constructor(url: string, status: number) {
    super(`${url}: ${status}`);
    this.status = status;
  }
}

/**
 * Fetches a URL, within `timeout` milliseconds an attempt. A build fetches hundreds of files, and the odd one fails; so it retries, unless the server made clear
 * that trying again will not help.
 */
export async function get(url: string, timeout = 5 * 60_000): Promise<Buffer> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) throw new StatusError(url, response.status);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 3 || (error instanceof StatusError && error.status < 500)) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}
