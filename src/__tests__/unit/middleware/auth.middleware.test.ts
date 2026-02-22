import 'reflect-metadata';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { authMiddleware } from '../../../middleware/auth.middleware';
import { UnauthorizedError } from '../../../shared/errors';

describe('authMiddleware', () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let mockNext: jest.Mock<NextFunction>;
  const TEST_SECRET = 'test-jwt-secret-key';

  beforeEach(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    mockReq = {
      headers: {},
    };
    mockRes = {};
    mockNext = jest.fn();
  });

  afterEach(() => {
    delete process.env.JWT_SECRET;
  });

  function createToken(payload: { sub: string; email: string; tier: string }, secret?: string): string {
    return jwt.sign(payload, secret ?? TEST_SECRET, { expiresIn: '24h' });
  }

  describe('rejects request without Authorization header', () => {
    it('should throw UnauthorizedError when Authorization header is missing', () => {
      mockReq.headers = {};

      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(UnauthorizedError);

      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow('Missing or invalid Authorization header');

      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should throw UnauthorizedError when Authorization header is undefined', () => {
      mockReq.headers = { authorization: undefined };

      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(UnauthorizedError);
    });
  });

  describe('rejects request with invalid token format', () => {
    it('should throw UnauthorizedError when Authorization header does not start with Bearer', () => {
      mockReq.headers = { authorization: 'Basic some-token' };

      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(UnauthorizedError);
      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow('Missing or invalid Authorization header');

      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should throw UnauthorizedError when Authorization header is just "Bearer" without token', () => {
      mockReq.headers = { authorization: 'Bearer' };

      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(UnauthorizedError);
    });

    it('should throw UnauthorizedError when Authorization header has no space after Bearer', () => {
      mockReq.headers = { authorization: 'Bearertoken123' };

      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(UnauthorizedError);
    });
  });

  describe('rejects request with invalid JWT', () => {
    it('should throw UnauthorizedError for a completely invalid token string', () => {
      mockReq.headers = { authorization: 'Bearer not-a-valid-jwt' };

      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(UnauthorizedError);
      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow('Invalid or expired token');

      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should throw UnauthorizedError for a token signed with wrong secret', () => {
      const token = createToken(
        { sub: 'user-1', email: 'test@example.com', tier: 'individual' },
        'wrong-secret',
      );
      mockReq.headers = { authorization: `Bearer ${token}` };

      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(UnauthorizedError);
      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow('Invalid or expired token');
    });

    it('should throw UnauthorizedError for an expired token', () => {
      const token = jwt.sign(
        { sub: 'user-1', email: 'test@example.com', tier: 'individual' },
        TEST_SECRET,
        { expiresIn: '-1s' },
      );
      mockReq.headers = { authorization: `Bearer ${token}` };

      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow(UnauthorizedError);
      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).toThrow('Invalid or expired token');
    });
  });

  describe('attaches user to request with valid JWT', () => {
    it('should call next() and attach user for a valid token', () => {
      const token = createToken({
        sub: 'user-123',
        email: 'user@example.com',
        tier: 'enterprise',
      });
      mockReq.headers = { authorization: `Bearer ${token}` };

      authMiddleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      expect(mockReq.user).toBeDefined();
    });

    it('should set user.id from JWT sub claim', () => {
      const token = createToken({
        sub: 'user-abc-456',
        email: 'user@example.com',
        tier: 'startup',
      });
      mockReq.headers = { authorization: `Bearer ${token}` };

      authMiddleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockReq.user!.id).toBe('user-abc-456');
    });

    it('should not throw for valid token', () => {
      const token = createToken({
        sub: 'user-1',
        email: 'test@example.com',
        tier: 'individual',
      });
      mockReq.headers = { authorization: `Bearer ${token}` };

      expect(() => {
        authMiddleware(mockReq as Request, mockRes as Response, mockNext);
      }).not.toThrow();
    });
  });

  describe('extracts correct user properties (sub, email, tier)', () => {
    it('should map sub to id', () => {
      const token = createToken({
        sub: 'user-789',
        email: 'john@company.com',
        tier: 'enterprise',
      });
      mockReq.headers = { authorization: `Bearer ${token}` };

      authMiddleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockReq.user).toEqual({
        id: 'user-789',
        email: 'john@company.com',
        tier: 'enterprise',
      });
    });

    it('should correctly extract email', () => {
      const token = createToken({
        sub: 'user-1',
        email: 'alice@startup.io',
        tier: 'startup',
      });
      mockReq.headers = { authorization: `Bearer ${token}` };

      authMiddleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockReq.user!.email).toBe('alice@startup.io');
    });

    it('should correctly extract tier as enterprise', () => {
      const token = createToken({
        sub: 'user-1',
        email: 'test@example.com',
        tier: 'enterprise',
      });
      mockReq.headers = { authorization: `Bearer ${token}` };

      authMiddleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockReq.user!.tier).toBe('enterprise');
    });

    it('should correctly extract tier as startup', () => {
      const token = createToken({
        sub: 'user-2',
        email: 'test@startup.com',
        tier: 'startup',
      });
      mockReq.headers = { authorization: `Bearer ${token}` };

      authMiddleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockReq.user!.tier).toBe('startup');
    });

    it('should correctly extract tier as individual', () => {
      const token = createToken({
        sub: 'user-3',
        email: 'individual@example.com',
        tier: 'individual',
      });
      mockReq.headers = { authorization: `Bearer ${token}` };

      authMiddleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockReq.user!.tier).toBe('individual');
    });

    it('should handle extra JWT fields gracefully (only extract sub, email, tier)', () => {
      const token = jwt.sign(
        {
          sub: 'user-extra',
          email: 'extra@example.com',
          tier: 'enterprise',
          randomField: 'should-be-ignored',
          iat: Math.floor(Date.now() / 1000),
        },
        TEST_SECRET,
        { expiresIn: '24h' },
      );
      mockReq.headers = { authorization: `Bearer ${token}` };

      authMiddleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockReq.user).toEqual({
        id: 'user-extra',
        email: 'extra@example.com',
        tier: 'enterprise',
      });
      // Ensure extra fields are NOT on the user object
      expect((mockReq.user as any).randomField).toBeUndefined();
    });
  });
});
