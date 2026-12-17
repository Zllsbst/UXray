import dns from 'node:dns/promises';
import net from 'node:net';

/**
 * Checks if an IPv4 address is in private, loopback, link-local, or reserved ranges.
 * @param {string} ip
 * @returns {boolean}
 */
export function isPrivateIpv4(ip) {
  const parts = ip.split('.').map((p) => parseInt(p, 10));
  if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
    return true;
  }

  const [b0, b1] = parts;

  // 0.0.0.0/8 (current network / unspecified)
  if (b0 === 0) return true;

  // 10.0.0.0/8 (private)
  if (b0 === 10) return true;

  // 127.0.0.0/8 (loopback)
  if (b0 === 127) return true;

  // 169.254.0.0/16 (link-local / cloud metadata)
  if (b0 === 169 && b1 === 254) return true;

  // 172.16.0.0/12 (private: 172.16.0.0 - 172.31.255.255)
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;

  // 192.168.0.0/16 (private)
  if (b0 === 192 && b1 === 168) return true;

  // 100.64.0.0/10 (carrier-grade NAT)
  if (b0 === 100 && b1 >= 64 && b1 <= 127) return true;

  // 192.0.0.0/24 (IETF protocol assignments), 192.0.2.0/24 (TEST-NET-1)
  if (b0 === 192 && b1 === 0) return true;

  // 198.51.100.0/24 (TEST-NET-2), 198.18.0.0/15 (benchmark)
  if (b0 === 198 && (b1 === 51 || b1 === 18 || b1 === 19)) return true;

  // 203.0.113.0/24 (TEST-NET-3)
  if (b0 === 203 && b1 === 0) return true;

  // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved/future)
  if (b0 >= 224) return true;

  // 255.255.255.255 (broadcast)
  if (ip === '255.255.255.255') return true;

  return false;
}

/**
 * Checks if an IPv6 address is in loopback, unique local, link-local, or IPv4-mapped private ranges.
 * @param {string} ip
 * @returns {boolean}
 */
export function isPrivateIpv6(ip) {
  const normalized = ip.toLowerCase();

  // ::1 (loopback)
  if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1') return true;

  // :: (unspecified)
  if (normalized === '::' || normalized === '0:0:0:0:0:0:0:0') return true;

  // Check for IPv4-mapped IPv6 address, e.g. ::ffff:192.168.1.1 or ::ffff:c0a8:0101
  if (normalized.startsWith('::ffff:') || normalized.startsWith('0:0:0:0:0:ffff:')) {
    const v4Part = normalized.replace(/^::ffff:|^0:0:0:0:0:ffff:/, '');
    if (net.isIPv4(v4Part)) {
      return isPrivateIpv4(v4Part);
    }
    // Hex IPv4 mapped (e.g. ::ffff:7f00:1)
    const hexParts = v4Part.split(':');
    if (hexParts.length === 2) {
      const h0 = parseInt(hexParts[0], 16);
      const h1 = parseInt(hexParts[1], 16);
      if (!isNaN(h0) && !isNaN(h1)) {
        const ip4 = `${(h0 >> 8) & 0xff}.${h0 & 0xff}.${(h1 >> 8) & 0xff}.${h1 & 0xff}`;
        return isPrivateIpv4(ip4);
      }
    }
  }

  // fc00::/7 (unique local address)
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;

  // fe80::/10 (link-local)
  if (
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb')
  ) {
    return true;
  }

  return false;
}

/**
 * Checks if an IP (v4 or v6) is private / loopback / link-local.
 * @param {string} ip
 * @returns {boolean}
 */
export function isPrivateIp(ip) {
  const family = net.isIP(ip);
  if (family === 4) {
    return isPrivateIpv4(ip);
  }
  if (family === 6) {
    return isPrivateIpv6(ip);
  }
  return true; // Not a valid IP -> treat as unsafe
}

/**
 * Dev-only escape hatch so UXray can analyze its own UI on localhost. Never active in production.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
export function privateHostsAllowed(env = process.env) {
  return env.ALLOW_PRIVATE_HOSTS === '1' && env.NODE_ENV !== 'production';
}

export class UrlValidationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'UrlValidationError';
    this.code = code;
  }
}

/**
 * Parses URL string, validates protocol, resolves DNS hostname, and ensures no resolved IP is private/local.
 * @param {string} inputUrl
 * @returns {Promise<{ url: string, parsed: URL }>}
 */
export async function validateAndResolveUrl(inputUrl) {
  if (!inputUrl || typeof inputUrl !== 'string' || !inputUrl.trim()) {
    throw new UrlValidationError(
      'invalid_url',
      'Geçerli bir http veya https adresi girin.',
    );
  }

  let parsed;
  try {
    parsed = new URL(inputUrl.trim());
  } catch {
    throw new UrlValidationError(
      'invalid_url',
      'Geçerli bir http veya https adresi girin.',
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new UrlValidationError(
      'invalid_url',
      'Geçerli bir http veya https adresi girin.',
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new UrlValidationError(
      'invalid_url',
      'Geçerli bir http veya https adresi girin.',
    );
  }

  if (privateHostsAllowed()) {
    return { url: parsed.toString(), parsed };
  }

  // Check if hostname is localhost or special local names
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new UrlValidationError(
      'ssrf_rejected',
      'Özel veya yerel ağ adresleri analiz edilemez.',
    );
  }

  // If hostname is directly an IP address
  const ipFamily = net.isIP(hostname);
  if (ipFamily !== 0) {
    if (isPrivateIp(hostname)) {
      throw new UrlValidationError(
        'ssrf_rejected',
        'Özel veya yerel ağ adresleri analiz edilemez.',
      );
    }
    return { url: parsed.toString(), parsed };
  }

  // Resolve hostname via DNS
  let addresses;
  try {
    addresses = await dns.lookup(hostname, { all: true });
  } catch (err) {
    if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
      throw new UrlValidationError(
        'invalid_url',
        'Geçerli bir http veya https adresi girin.',
      );
    }
    throw new UrlValidationError(
      'invalid_url',
      'Geçerli bir http veya https adresi girin.',
    );
  }

  if (!addresses || addresses.length === 0) {
    throw new UrlValidationError(
      'invalid_url',
      'Geçerli bir http veya https adresi girin.',
    );
  }

  for (const record of addresses) {
    if (isPrivateIp(record.address)) {
      throw new UrlValidationError(
        'ssrf_rejected',
        'Özel veya yerel ağ adresleri analiz edilemez.',
      );
    }
  }

  return { url: parsed.toString(), parsed };
}

const MAX_REDIRECTS = 5;

/**
 * fetch with manual redirects: every hop is checked with the validator before it is requested.
 * @param {string} url
 * @param {RequestInit} init
 * @param {Function} validator
 * @returns {Promise<Response>}
 */
export async function fetchValidated(url, init, validator) {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await validator(current);
    const res = await fetch(current, { ...init, redirect: 'manual' });
    const location = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (!location) return res;
    current = new URL(location, current).toString();
  }
  throw new UrlValidationError('too_many_redirects', 'Çok fazla yönlendirme.');
}
