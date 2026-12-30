import { beforeEach, describe, expect, it, vi } from 'vitest';

const protect = vi.fn();
const isSpoofedBot = vi.fn();

vi.mock('../src/lib/arcjet.ts', () => ({ default: { protect } }));
vi.mock('@arcjet/inspect', () => ({ isSpoofedBot }));

const makeRes = () => {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  return res;
};

const makeDecision = ({ denied = false, rateLimit = false, bot = false } = {}) => ({
  isDenied: () => denied,
  reason: { isRateLimit: () => rateLimit, isBot: () => bot },
  results: [{}],
});

const run = async () => {
  const { arcjetProtection } = await import('../src/middleware/arcjet.middleware.ts');
  const req = {} as any;
  const res = makeRes();
  const next = vi.fn();
  await arcjetProtection(req, res as any, next);
  return { req, res, next };
};

describe('arcjetProtection middleware', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    isSpoofedBot.mockReturnValue(false);
  });

  it('calls next for allowed requests', async () => {
    protect.mockResolvedValue(makeDecision());

    const { req, res, next } = await run();

    expect(protect).toHaveBeenCalledWith(req);
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it.each([
    ['rate limited', { rateLimit: true }, 429, 'Too many requests. Please try again later.'],
    ['bot', { bot: true }, 403, 'Bot Access denied.'],
    ['policy-denied', {}, 403, 'Access denied by security policy'],
  ])('blocks %s requests', async (_name, reason, status, message) => {
    protect.mockResolvedValue(makeDecision({ denied: true, ...reason }));

    const { res, next } = await run();

    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.json).toHaveBeenCalledWith({ message });
    expect(next).not.toHaveBeenCalled();
  });

  it('blocks spoofed bots even when the decision allows them', async () => {
    protect.mockResolvedValue(makeDecision());
    isSpoofedBot.mockReturnValue(true);

    const { res, next } = await run();

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Spoofed bot detected' }),
    );
    expect(next).not.toHaveBeenCalled();
  });

  it('fails open when Arcjet throws', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    protect.mockRejectedValue(new Error('arcjet down'));

    const { res, next } = await run();

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
