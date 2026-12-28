import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request, Response } from 'express';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { FirebaseAuthGuard } from './guards/firebase-auth.guard';

describe('AuthController', () => {
  let controller: AuthController;
  let authServiceMock: {
    register: jest.Mock;
    login: jest.Mock;
    refreshSession: jest.Mock;
    logout: jest.Mock;
    verifyOtp: jest.Mock;
  };
  let mockRes: {
    cookie: jest.Mock;
    clearCookie: jest.Mock;
  };

  beforeEach(async () => {
    authServiceMock = {
      register: jest.fn(),
      login: jest.fn(),
      refreshSession: jest.fn(),
      logout: jest.fn().mockResolvedValue(undefined),
      verifyOtp: jest.fn(),
    };
    mockRes = {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authServiceMock }],
    })
      .overrideGuard(FirebaseAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('returns refreshToken alongside accessToken and sets cookie on login and register', async () => {
    const mockUser = {
      id: 'user-1',
      email: 'alice@example.com',
      username: 'alice',
      role: 'USER',
    };
    authServiceMock.login.mockResolvedValueOnce({
      user: mockUser,
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
    });

    const loginRes = await controller.login(
      { identifier: 'alice@example.com', password: 'Password123!' },
      mockRes as unknown as Response,
    );
    expect(loginRes).toEqual({
      user: mockUser,
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
    });
    expect(mockRes.cookie).toHaveBeenCalledWith(
      'refreshToken',
      'refresh-1',
      expect.objectContaining({ httpOnly: true, path: '/api/auth' }),
    );

    authServiceMock.register.mockResolvedValueOnce({
      user: mockUser,
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
    });

    const regRes = await controller.register(
      {
        firstName: 'Alice',
        lastName: 'Smith',
        age: 25,
        email: 'alice@example.com',
        password: 'Password123!',
      },
      mockRes as unknown as Response,
    );
    expect(regRes).toEqual({
      user: mockUser,
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
    });
  });

  it('returns refreshToken for existing-user OTP login', async () => {
    const mockUser = {
      id: 'user-1',
      email: 'alice@example.com',
      username: 'alice',
      role: 'USER',
    };
    authServiceMock.verifyOtp.mockResolvedValueOnce({
      isNewUser: false,
      user: mockUser,
      accessToken: 'otp-access',
      refreshToken: 'otp-refresh',
    });

    const res = await controller.verifyOtp(
      { email: 'alice@example.com', code: '123456', purpose: 'login' },
      mockRes as unknown as Response,
    );
    expect(res).toEqual({
      isNewUser: false,
      user: mockUser,
      accessToken: 'otp-access',
      refreshToken: 'otp-refresh',
    });
    expect(mockRes.cookie).toHaveBeenCalledWith(
      'refreshToken',
      'otp-refresh',
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it('refreshes session using body refreshToken fallback when cookie is absent and throws if missing', async () => {
    await expect(
      controller.refresh(
        { cookies: {} } as unknown as Request,
        mockRes as unknown as Response,
        undefined,
      ),
    ).rejects.toThrow(UnauthorizedException);

    authServiceMock.refreshSession.mockResolvedValueOnce({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
    });

    const refreshed = await controller.refresh(
      { cookies: {} } as unknown as Request,
      mockRes as unknown as Response,
      'body-refresh-token',
    );
    expect(authServiceMock.refreshSession).toHaveBeenCalledWith('body-refresh-token');
    expect(refreshed).toEqual({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
    });
    expect(mockRes.cookie).toHaveBeenCalledWith(
      'refreshToken',
      'new-refresh',
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it('logs out using body refreshToken fallback and clears cookie', async () => {
    const res = await controller.logout(
      { cookies: {} } as unknown as Request,
      mockRes as unknown as Response,
      'body-logout-token',
    );

    expect(authServiceMock.logout).toHaveBeenCalledWith('body-logout-token');
    expect(mockRes.clearCookie).toHaveBeenCalledWith(
      'refreshToken',
      expect.objectContaining({ httpOnly: true, path: '/api/auth' }),
    );
    expect(res).toEqual({ message: 'Logged out successfully' });
  });
});
