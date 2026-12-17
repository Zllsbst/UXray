import { describe, it, expect, vi } from 'vitest';
import dns from 'node:dns/promises';
import {
  isPrivateIp,
  isPrivateIpv4,
  isPrivateIpv6,
  validateAndResolveUrl,
  UrlValidationError,
  privateHostsAllowed,
} from '../src/utils/url.js';

describe('URL and SSRF Validator', () => {
  describe('IPv4 private/reserved ranges', () => {
    it('identifies loopback addresses', () => {
      expect(isPrivateIpv4('127.0.0.1')).toBe(true);
      expect(isPrivateIpv4('127.255.255.255')).toBe(true);
    });

    it('identifies private RFC1918 addresses', () => {
      expect(isPrivateIpv4('10.0.0.1')).toBe(true);
      expect(isPrivateIpv4('10.254.1.1')).toBe(true);
      expect(isPrivateIpv4('172.16.0.1')).toBe(true);
      expect(isPrivateIpv4('172.31.255.254')).toBe(true);
      expect(isPrivateIpv4('192.168.1.1')).toBe(true);
      expect(isPrivateIpv4('192.168.254.254')).toBe(true);
    });

    it('identifies link-local and cloud metadata addresses', () => {
      expect(isPrivateIpv4('169.254.169.254')).toBe(true);
      expect(isPrivateIpv4('169.254.1.1')).toBe(true);
    });

    it('identifies unspecified and broadcast addresses', () => {
      expect(isPrivateIpv4('0.0.0.0')).toBe(true);
      expect(isPrivateIpv4('255.255.255.255')).toBe(true);
    });

    it('allows public IPv4 addresses', () => {
      expect(isPrivateIpv4('8.8.8.8')).toBe(false);
      expect(isPrivateIpv4('1.1.1.1')).toBe(false);
      expect(isPrivateIpv4('93.184.216.34')).toBe(false);
      expect(isPrivateIpv4('172.15.255.255')).toBe(false);
      expect(isPrivateIpv4('172.32.0.0')).toBe(false);
    });
  });

  describe('IPv6 private/reserved ranges', () => {
    it('identifies loopback and unspecified', () => {
      expect(isPrivateIpv6('::1')).toBe(true);
      expect(isPrivateIpv6('::')).toBe(true);
    });

    it('identifies unique local addresses', () => {
      expect(isPrivateIpv6('fc00::1')).toBe(true);
      expect(isPrivateIpv6('fd12:3456:789a::1')).toBe(true);
    });

    it('identifies link-local addresses', () => {
      expect(isPrivateIpv6('fe80::1')).toBe(true);
      expect(isPrivateIpv6('febf::ffff')).toBe(true);
    });

    it('identifies IPv4-mapped private addresses', () => {
      expect(isPrivateIpv6('::ffff:127.0.0.1')).toBe(true);
      expect(isPrivateIpv6('::ffff:192.168.1.1')).toBe(true);
      expect(isPrivateIpv6('::ffff:10.0.0.1')).toBe(true);
      expect(isPrivateIpv6('::ffff:8.8.8.8')).toBe(false);
    });

    it('allows public IPv6 addresses', () => {
      expect(isPrivateIpv6('2606:4700:4700::1111')).toBe(false);
      expect(isPrivateIpv6('2001:4860:4860::8888')).toBe(false);
    });
  });

  describe('isPrivateIp wrapper', () => {
    it('checks v4 and v6 correctly', () => {
      expect(isPrivateIp('127.0.0.1')).toBe(true);
      expect(isPrivateIp('::1')).toBe(true);
      expect(isPrivateIp('93.184.216.34')).toBe(false);
      expect(isPrivateIp('2606:4700:4700::1111')).toBe(false);
      expect(isPrivateIp('invalid-ip')).toBe(true);
    });
  });

  describe('validateAndResolveUrl', () => {
    it('accepts valid public domain URLs', async () => {
      vi.spyOn(dns, 'lookup').mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }]);
      const result = await validateAndResolveUrl('https://example.com');
      expect(result.url).toBe('https://example.com/');
      expect(result.parsed.hostname).toBe('example.com');
    });

    it('accepts valid public IP URLs', async () => {
      const result = await validateAndResolveUrl('http://93.184.216.34/test');
      expect(result.url).toBe('http://93.184.216.34/test');
    });

    it('rejects empty or malformed input', async () => {
      await expect(validateAndResolveUrl('')).rejects.toThrow(UrlValidationError);
      await expect(validateAndResolveUrl('not-a-url')).rejects.toThrow(
        'Geçerli bir http veya https adresi girin.',
      );
      await expect(validateAndResolveUrl(null)).rejects.toThrow(UrlValidationError);
    });

    it('rejects unsupported protocols', async () => {
      await expect(validateAndResolveUrl('ftp://example.com')).rejects.toMatchObject({
        code: 'invalid_url',
      });
      await expect(
        validateAndResolveUrl('javascript:alert(1)'),
      ).rejects.toMatchObject({
        code: 'invalid_url',
      });
      await expect(validateAndResolveUrl('file:///etc/passwd')).rejects.toMatchObject({
        code: 'invalid_url',
      });
    });

    it('rejects localhost and private hostnames', async () => {
      await expect(validateAndResolveUrl('http://localhost')).rejects.toMatchObject({
        code: 'ssrf_rejected',
        message: 'Özel veya yerel ağ adresleri analiz edilemez.',
      });
      await expect(
        validateAndResolveUrl('http://service.local'),
      ).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
      await expect(
        validateAndResolveUrl('http://server.internal'),
      ).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
    });

    it('rejects private IPv4 literals', async () => {
      await expect(
        validateAndResolveUrl('http://127.0.0.1:8080/path'),
      ).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
      await expect(
        validateAndResolveUrl('http://192.168.1.1/admin'),
      ).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
      await expect(
        validateAndResolveUrl('http://169.254.169.254/latest/meta-data'),
      ).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
    });

    it('rejects domains that resolve to a private address', async () => {
      vi.spyOn(dns, 'lookup').mockResolvedValueOnce([{ address: '10.0.0.5', family: 4 }]);
      await expect(validateAndResolveUrl('https://intranet.example')).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
    });

    it('rejects private IPv6 literals', async () => {
      await expect(validateAndResolveUrl('http://[::1]:3000')).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
      await expect(
        validateAndResolveUrl('http://[fe80::1]/test'),
      ).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
    });
  });

  describe('ALLOW_PRIVATE_HOSTS dev flag', () => {
    it('is off by default and localhost is rejected', async () => {
      expect(privateHostsAllowed({})).toBe(false);
      vi.stubEnv('ALLOW_PRIVATE_HOSTS', '');
      await expect(validateAndResolveUrl('http://localhost:5173')).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
      vi.unstubAllEnvs();
    });

    it('allows localhost when set outside production, and is ignored in production', async () => {
      vi.stubEnv('ALLOW_PRIVATE_HOSTS', '1');
      vi.stubEnv('NODE_ENV', 'development');
      await expect(validateAndResolveUrl('http://localhost:5173')).resolves.toMatchObject({
        url: 'http://localhost:5173/',
      });
      vi.stubEnv('NODE_ENV', 'production');
      await expect(validateAndResolveUrl('http://localhost:5173')).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
      vi.unstubAllEnvs();
    });
  });
});
