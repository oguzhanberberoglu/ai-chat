import 'reflect-metadata';
import { Request, Response, NextFunction } from 'express';
import { rateLimiter, clearRateLimitStore } from '../../../middleware/rate-limiter.middleware';
import { RateLimitError } from '../../../shared/errors';

describe('rateLimiter middleware', () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let mockNext: jest.Mock<NextFunction>;
  let setHeaderMock: jest.Mock;

  beforeEach(() => {
    clearRateLimitStore();

    setHeaderMock = jest.fn();

    mockReq = {
      method: 'GET',
      baseUrl: '/api',
      path: '/chats',
      ip: '127.0.0.1',
      user: undefined,
    };
    mockRes = {
      setHeader: setHeaderMock,
    };
    mockNext = jest.fn();
  });

  afterEach(() => {
    clearRateLimitStore();
  });

  describe('allows requests under limit', () => {
    it('should allow the first request', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 5 });

      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
    });

    it('should allow requests up to the limit', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 3 });

      for (let i = 0; i < 3; i++) {
        mockNext.mockClear();
        middleware(mockReq as Request, mockRes as Response, mockNext);
        expect(mockNext).toHaveBeenCalledTimes(1);
      }
    });

    it('should allow exactly maxRequests number of requests', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 5 });

      for (let i = 0; i < 5; i++) {
        mockNext.mockClear();
        middleware(mockReq as Request, mockRes as Response, mockNext);
        expect(mockNext).toHaveBeenCalledTimes(1);
      }
    });
  });

  describe('blocks requests over limit', () => {
    it('should throw RateLimitError when exceeding maxRequests', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 2 });

      // First 2 requests should succeed
      middleware(mockReq as Request, mockRes as Response, mockNext);
      middleware(mockReq as Request, mockRes as Response, mockNext);

      // Third request should be rate-limited
      expect(() => {
        middleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(RateLimitError);
    });

    it('should throw with correct error message', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 1 });

      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(() => {
        middleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow('Too many requests. Please try again later.');
    });

    it('should continue to block after first rate limit hit', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 1 });

      middleware(mockReq as Request, mockRes as Response, mockNext);

      // Multiple subsequent requests should all fail
      for (let i = 0; i < 3; i++) {
        expect(() => {
          middleware(mockReq as Request, mockRes as Response, mockNext);
        }).toThrow(RateLimitError);
      }
    });
  });

  describe('resets after window expires', () => {
    it('should allow requests after the window expires', () => {
      jest.useFakeTimers();

      const windowMs = 1000;
      const middleware = rateLimiter({ windowMs, maxRequests: 1 });

      // First request succeeds
      middleware(mockReq as Request, mockRes as Response, mockNext);
      expect(mockNext).toHaveBeenCalledTimes(1);

      // Second request is rate-limited
      expect(() => {
        middleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(RateLimitError);

      // Advance time past the window
      jest.advanceTimersByTime(windowMs + 1);

      // Request should succeed again
      mockNext.mockClear();
      middleware(mockReq as Request, mockRes as Response, mockNext);
      expect(mockNext).toHaveBeenCalledTimes(1);

      jest.useRealTimers();
    });

    it('should not reset before window expires', () => {
      jest.useFakeTimers();

      const windowMs = 5000;
      const middleware = rateLimiter({ windowMs, maxRequests: 1 });

      middleware(mockReq as Request, mockRes as Response, mockNext);

      // Advance only halfway through the window
      jest.advanceTimersByTime(windowMs / 2);

      expect(() => {
        middleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(RateLimitError);

      jest.useRealTimers();
    });

    it('should reset the count fully after window expires', () => {
      jest.useFakeTimers();

      const windowMs = 1000;
      const middleware = rateLimiter({ windowMs, maxRequests: 2 });

      // Use up all requests
      middleware(mockReq as Request, mockRes as Response, mockNext);
      middleware(mockReq as Request, mockRes as Response, mockNext);
      expect(() => {
        middleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(RateLimitError);

      // Advance past window
      jest.advanceTimersByTime(windowMs + 1);

      // Should get full allowance again
      mockNext.mockClear();
      middleware(mockReq as Request, mockRes as Response, mockNext);
      expect(mockNext).toHaveBeenCalledTimes(1);

      middleware(mockReq as Request, mockRes as Response, mockNext);
      expect(mockNext).toHaveBeenCalledTimes(2);

      jest.useRealTimers();
    });
  });

  describe('uses userId as key for authenticated users', () => {
    it('should use userId for authenticated requests', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 1 });

      // Authenticated user 1
      const req1: Partial<Request> = {
        ...mockReq,
        user: { id: 'user-1', email: 'u1@test.com', tier: 'individual' as const },
      };

      // Authenticated user 2
      const req2: Partial<Request> = {
        ...mockReq,
        user: { id: 'user-2', email: 'u2@test.com', tier: 'individual' as const },
      };

      // Both users should be able to make their own request
      middleware(req1 as Request, mockRes as Response, mockNext);
      mockNext.mockClear();
      middleware(req2 as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
    });

    it('should track limits separately per user', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 1 });

      const req1: Partial<Request> = {
        ...mockReq,
        user: { id: 'user-A', email: 'a@test.com', tier: 'enterprise' as const },
      };
      const req2: Partial<Request> = {
        ...mockReq,
        user: { id: 'user-B', email: 'b@test.com', tier: 'enterprise' as const },
      };

      // user-A uses their one request
      middleware(req1 as Request, mockRes as Response, mockNext);

      // user-A should be rate limited
      expect(() => {
        middleware(req1 as Request, mockRes as Response, mockNext);
      }).toThrow(RateLimitError);

      // user-B should still be allowed
      mockNext.mockClear();
      middleware(req2 as Request, mockRes as Response, mockNext);
      expect(mockNext).toHaveBeenCalledTimes(1);
    });

    it('should fall back to IP address for unauthenticated requests', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 1 });

      const unauthReq: Partial<Request> = {
        ...mockReq,
        user: undefined,
        ip: '192.168.1.1',
      };

      middleware(unauthReq as Request, mockRes as Response, mockNext);

      // Second request from same IP should be rate limited
      expect(() => {
        middleware(unauthReq as Request, mockRes as Response, mockNext);
      }).toThrow(RateLimitError);
    });

    it('should track different routes separately for the same user', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 1 });

      const reqChats: Partial<Request> = {
        ...mockReq,
        user: { id: 'user-1', email: 'u1@test.com', tier: 'individual' as const },
        path: '/chats',
      };

      const reqMessages: Partial<Request> = {
        ...mockReq,
        user: { id: 'user-1', email: 'u1@test.com', tier: 'individual' as const },
        path: '/messages',
      };

      // Request to /chats
      middleware(reqChats as Request, mockRes as Response, mockNext);

      // Request to /messages - different key, should succeed
      mockNext.mockClear();
      middleware(reqMessages as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
    });
  });

  describe('sets rate limit headers', () => {
    it('should set X-RateLimit-Limit header', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 10 });

      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(setHeaderMock).toHaveBeenCalledWith('X-RateLimit-Limit', 10);
    });

    it('should set X-RateLimit-Remaining header on first request', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 10 });

      middleware(mockReq as Request, mockRes as Response, mockNext);

      // First request: remaining should be maxRequests - 1 = 9
      expect(setHeaderMock).toHaveBeenCalledWith('X-RateLimit-Remaining', 9);
    });

    it('should decrement X-RateLimit-Remaining with each request', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 5 });

      // First request
      middleware(mockReq as Request, mockRes as Response, mockNext);
      expect(setHeaderMock).toHaveBeenCalledWith('X-RateLimit-Remaining', 4);

      // Second request
      setHeaderMock.mockClear();
      middleware(mockReq as Request, mockRes as Response, mockNext);
      expect(setHeaderMock).toHaveBeenCalledWith('X-RateLimit-Remaining', 3);

      // Third request
      setHeaderMock.mockClear();
      middleware(mockReq as Request, mockRes as Response, mockNext);
      expect(setHeaderMock).toHaveBeenCalledWith('X-RateLimit-Remaining', 2);
    });

    it('should set X-RateLimit-Remaining to 0 when rate limited', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 1 });

      middleware(mockReq as Request, mockRes as Response, mockNext);

      setHeaderMock.mockClear();
      try {
        middleware(mockReq as Request, mockRes as Response, mockNext);
      } catch {
        // Expected to throw
      }

      expect(setHeaderMock).toHaveBeenCalledWith('X-RateLimit-Remaining', 0);
    });

    it('should set X-RateLimit-Reset header', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 10 });

      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(setHeaderMock).toHaveBeenCalledWith(
        'X-RateLimit-Reset',
        expect.any(Number),
      );
    });

    it('should set X-RateLimit-Reset to a future timestamp in seconds', () => {
      jest.useFakeTimers();
      const now = Date.now();
      jest.setSystemTime(now);

      const windowMs = 60_000;
      const middleware = rateLimiter({ windowMs, maxRequests: 10 });

      middleware(mockReq as Request, mockRes as Response, mockNext);

      const expectedResetTime = Math.ceil((now + windowMs) / 1000);
      expect(setHeaderMock).toHaveBeenCalledWith('X-RateLimit-Reset', expectedResetTime);

      jest.useRealTimers();
    });

    it('should set all three rate limit headers on each request', () => {
      const middleware = rateLimiter({ windowMs: 60_000, maxRequests: 10 });

      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(setHeaderMock).toHaveBeenCalledWith('X-RateLimit-Limit', expect.any(Number));
      expect(setHeaderMock).toHaveBeenCalledWith('X-RateLimit-Remaining', expect.any(Number));
      expect(setHeaderMock).toHaveBeenCalledWith('X-RateLimit-Reset', expect.any(Number));
    });
  });
});
