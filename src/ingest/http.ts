const USER_AGENT =
  "Fiveshare/1.0 (public campus calendar aggregator; +https://github.com/nanaabat/fiveshare)";

export async function fetchText(url: string, timeoutMs = 25000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json, text/calendar, application/rss+xml, application/xml, text/html;q=0.8, */*;q=0.5",
      },
    });
    if (response.status === 405 || response.status === 403) {
      await response.body?.cancel();
      const browser = await fetch(url, {
        signal: controller.signal,
        redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/calendar, application/rss+xml, application/xml, application/json, text/html;q=0.8, */*;q=0.5",
        },
      });
      if (browser.ok) {
        const browserText = await browser.text();
        if (/human verification|awsWafCookieDomainList|gokuProps/i.test(browserText.slice(0, 1500))) {
          throw new Error(`The host returned a bot check instead of a calendar (${url})`);
        }
        return browserText;
      }
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${url}`);
    }
    const text = await response.text();
    if (/human verification|awsWafCookieDomainList|gokuProps/i.test(text.slice(0, 1500))) {
      throw new Error(`The host returned a bot check instead of a calendar (${url})`);
    }
    return text;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Timed out fetching ${url}`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function fillTemplate(url: string, values: Record<string, string | number>): string {
  return url.replace(/\{(\w+)\}/g, (_, key: string) => encodeURIComponent(String(values[key] ?? "")));
}
