import siteMeta from '../data/site.json' with { type: 'json' };

/**
 * 单一真源域名解析配置：
 * 1. 优先读取部署环境变量 SITE_URL 或 SITE_DOMAIN；
 * 2. 回退读取 src/data/site.json 中的 base_url / domain；
 * 3. 无正式域名时安全回落至合规占位主域名 DEFAULT_SITE_ORIGIN（零子域名，构建不报错）。
 */
export const DEFAULT_SITE_ORIGIN = 'https://2027jichang.example';

const BANNED_SUBDOMAIN_PREFIX = /^(?:www|blog|go|m|cdn)\./i;

export function normalizeApexOrigin(raw: string | undefined | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (BANNED_SUBDOMAIN_PREFIX.test(parsed.hostname)) {
      throw new Error(`禁止使用子域名: ${parsed.hostname}`);
    }
    return parsed.origin;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('禁止使用子域名')) {
      throw err;
    }
    return null;
  }
}

export function resolveSiteOrigin(): string {
  const fromEnv =
    normalizeApexOrigin(process.env.SITE_URL) ??
    normalizeApexOrigin(process.env.SITE_DOMAIN);
  if (fromEnv) return fromEnv;

  const cfg = siteMeta as { base_url?: string; domain?: string };
  return (
    normalizeApexOrigin(cfg.base_url) ??
    normalizeApexOrigin(cfg.domain) ??
    DEFAULT_SITE_ORIGIN
  );
}

export function resolveSiteHost(): string {
  return new URL(resolveSiteOrigin()).host;
}
