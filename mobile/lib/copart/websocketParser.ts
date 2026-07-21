/**
 * Copart G2 WebSocket Parser
 *
 * Copart's G2 WebSocket transmits messages often wrapped in multi-layered arrays
 * or objects, with the actual payload base64-encoded.
 * This utility recursively decodes those base64 structures to extract actual bid updates,
 * timer updates, and auction states.
 */

// Simple base64 decoder that works across RN JS engines without external deps if btoa/atob is missing
const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
function decodeBase64(input: string): string {
  let str = input.replace(/=+$/, '');
  let output = '';
  if (str.length % 4 == 1) {
    throw new Error("'atob' failed: The string to be decoded is not correctly encoded.");
  }
  for (
    let bc = 0, bs = 0, buffer, i = 0;
    (buffer = str.charAt(i++));
    ~buffer && ((bs = bc % 4 ? bs * 64 + buffer : buffer), bc++ % 4)
      ? (output += String.fromCharCode(255 & (bs >> ((-2 * bc) & 6))))
      : 0
  ) {
    buffer = chars.indexOf(buffer);
  }

  // Handle UTF-8 decoding properly
  try {
    return decodeURIComponent(escape(output));
  } catch (e) {
    return output;
  }
}

function isBase64(str: string): boolean {
  if (typeof str !== 'string') return false;
  if (str === '' || str.trim() === '') return false;
  // Very basic regex check for base64 JSON payload heuristic
  // Usually Copart payloads start with "ey" (which is base64 for '{"')
  const base64Regex = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
  return str.startsWith('ey') && base64Regex.test(str);
}

export function drillDownBase64(data: any): any {
  if (typeof data === 'string') {
    if (isBase64(data)) {
      try {
        const decoded = decodeBase64(data);
        const parsed = JSON.parse(decoded);
        // Recursively drill down if it's an object/array inside
        return drillDownBase64(parsed);
      } catch (e) {
        // If it parses base64 but fails JSON parsing, just return the decoded string
        return decodeBase64(data);
      }
    }
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => drillDownBase64(item));
  }

  if (data !== null && typeof data === 'object') {
    const processed: Record<string, any> = {};
    for (const key in data) {
      if (data.hasOwnProperty(key)) {
        processed[key] = drillDownBase64(data[key]);
      }
    }
    return processed;
  }

  return data;
}

/**
 * Main entry point to parse a raw WebSocket string from the RN WebView proxy interceptor.
 */
export function parseG2WebSocketMessage(rawString: string) {
  try {
    let json = JSON.parse(rawString);
    return drillDownBase64(json);
  } catch (e) {
    return rawString; // Not JSON
  }
}
