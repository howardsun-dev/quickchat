import aj from '../lib/arcjet.ts';
import { isSpoofedBot } from '@arcjet/inspect';
import type { Request, Response, NextFunction } from 'express';

export const arcjetProtection = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    // 🔍 DEBUG 1: what headers actually reach Express
    console.log('[arcjet debug] headers:', {
      xff: req.headers['x-forwarded-for'],
      cf: req.headers['cf-connecting-ip'],
      ua: req.headers['user-agent'],
      remote: req.socket.remoteAddress,
    });
    const decision = await aj.protect(req as any);
    // 🔍 DEBUG 2: what Arcjet decided and the IP info it used
    console.log('[arcjet debug] decision:', {
      conclusion: decision.conclusion,
      reason: decision.reason,
      ip: decision.ip,
      isHosting: decision.ip.isHosting(),
      isVpn: decision.ip.isVpn(),
      isProxy: decision.ip.isProxy(),
    });

    // const decision = await aj.protect(req as any);

    if (decision.isDenied()) {
      if (decision.reason.isRateLimit()) {
        return res
          .status(429)
          .json({ message: 'Too many requests. Please try again later.' });
      }

      if (decision.reason.isBot()) {
        return res.status(403).json({ message: 'Bot Access denied.' });
      }
      return res
        .status(403)
        .json({ message: 'Access denied by security policy' });
    }

    // Checking for spoofed bots
    if (decision.results.some(isSpoofedBot)) {
      return res.status(403).json({
        error: 'Spoofed bot detected',
        message: 'Malicious bot activity detected. Access denied.',
      });
    }

    next();
  } catch (error) {
    console.log('Arcjet Protection Error:', error);

    next();
  }
};
