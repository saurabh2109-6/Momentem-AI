import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let prismaMock: any;

  beforeEach(async () => {
    prismaMock = {
      isFallbackMode: true,
      getMockGoals: jest.fn().mockReturnValue([]),
      getMockHabits: jest.fn().mockReturnValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
  });

  it('handles goals missing startAt, endAt, or updatedAt without throwing', async () => {
    prismaMock.getMockGoals.mockReturnValue([
      {
        id: 'goal-1',
        userId: 'user-1',
        status: 'COMPLETED',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'goal-2',
        userId: 'user-1',
        title: 'Valid Goal',
        status: 'TODO',
        priority: 'HIGH',
        estimatedTime: 60,
        startAt: new Date().toISOString(),
        endAt: new Date(Date.now() + 3600_000).toISOString(),
      },
    ]);

    const result = await service.getUserAnalytics('user-1');

    expect(result.goalStats.total).toBe(2);
    expect(result.goalStats.completed).toBe(1);
    expect(result.goalStats.successRate).toBe(50);
    expect(result.burnoutRisk).toBe('Low');
  });
});
