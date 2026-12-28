import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { GoalsService } from './goals.service';
import { PrismaService } from '../prisma/prisma.service';
import { GoalPriority, GoalStatus, UpdateGoalDto } from './dto/create-goal.dto';

describe('GoalsService', () => {
  let service: GoalsService;
  let storedGoals: any[];
  let prismaMock: any;

  beforeEach(async () => {
    storedGoals = [];
    prismaMock = {
      isFallbackMode: true,
      getMockGoals: jest.fn(() => storedGoals),
      saveMockGoals: jest.fn((next) => {
        storedGoals = next;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GoalsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<GoalsService>(GoalsService);
  });

  it('rejects creating a goal on a past date', async () => {
    const pastStart = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const pastEnd = new Date(pastStart.getTime() + 30 * 60 * 1000);

    await expect(
      service.createGoal('user-1', {
        title: 'Backdated Task',
        priority: GoalPriority.MEDIUM,
        startAt: pastStart.toISOString(),
        endAt: pastEnd.toISOString(),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates goals for today or future dates and retains all past goals in listGoals', async () => {
    const pastStart = new Date(Date.now() - 72 * 60 * 60 * 1000);
    storedGoals.push({
      id: 'past-goal-1',
      userId: 'user-1',
      title: 'Past Stored Task',
      status: 'COMPLETED',
      startAt: pastStart.toISOString(),
      endAt: new Date(pastStart.getTime() + 30 * 60 * 1000).toISOString(),
    });

    const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const futureEnd = new Date(futureStart.getTime() + 30 * 60 * 1000);

    const created = await service.createGoal('user-1', {
      title: 'Tomorrow Plan',
      priority: GoalPriority.HIGH,
      startAt: futureStart.toISOString(),
      endAt: futureEnd.toISOString(),
    });

    expect(created.title).toBe('Tomorrow Plan');

    const allGoals = await service.listGoals('user-1');
    expect(allGoals).toHaveLength(2);
    expect(allGoals[0].id).toBe('past-goal-1');
    expect(allGoals[1].title).toBe('Tomorrow Plan');
  });

  it('preserves title, startAt, and all fields when toggling status via transformed UpdateGoalDto', async () => {
    const startAt = new Date().toISOString();
    const endAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    const created = await service.createGoal('user-1', {
      title: 'Stay Visible After Tick',
      description: 'Keep all fields intact',
      priority: GoalPriority.HIGH,
      category: 'Work',
      estimatedTime: 30,
      startAt,
      endAt,
    });

    // Simulate NestJS ValidationPipe({ transform: true }) producing undefined class fields
    const transformedDto = plainToInstance(UpdateGoalDto, { status: GoalStatus.COMPLETED });
    const updated = await service.updateGoal('user-1', created.id, transformedDto);

    expect(updated.status).toBe('COMPLETED');
    expect(updated.title).toBe('Stay Visible After Tick');
    expect(updated.startAt).toBe(created.startAt);
    expect(updated.endAt).toBe(created.endAt);
    expect(updated.priority).toBe('HIGH');
    expect(updated.category).toBe('Work');
  });
});
