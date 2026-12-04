/**
 * Safely parses JSON from API responses and surfaces clear errors when a proxy
 * or server returns an HTML error page (e.g. 413 Payload Too Large, 502, 504)
 * instead of JSON.
 */
export async function safeParseJsonResponse<T = Record<string, unknown>>(
  resp: Response
): Promise<T> {
  const rawText = await resp.text();
  const trimmed = rawText.trim();

  let parsed: unknown = null;
  if (trimmed.length > 0 && !trimmed.startsWith('<')) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = null;
    }
  }

  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (!resp.ok) {
      const msg =
        typeof obj.error === 'string' && obj.error
          ? obj.error
          : `Request failed (HTTP ${resp.status})`;
      throw new Error(msg);
    }
    return parsed as T;
  }

  if (resp.status === 413) {
    throw new Error(
      'Audio or video payload is too large for the server limit (HTTP 413). Please try a shorter clip.'
    );
  }
  if (resp.status === 502 || resp.status === 504) {
    throw new Error(
      `The server timed out while transcribing (HTTP ${resp.status}). Please try a shorter clip.`
    );
  }
  if (trimmed.startsWith('<')) {
    throw new Error(
      `Server returned an HTML error page (HTTP ${resp.status}) instead of JSON. Refresh the page or try a shorter clip.`
    );
  }

  throw new Error(
    trimmed || `Unexpected empty response from server (HTTP ${resp.status}).`
  );
}
