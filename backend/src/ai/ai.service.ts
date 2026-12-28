import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import axios from 'axios';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  private getGeminiUrl(): string {
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
    return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  }

  constructor(private prisma: PrismaService) {}

  private async getUserContext(userId: string) {
    if (this.prisma.isFallbackMode) {
      return {
        goals: this.prisma.getMockGoals().filter((g) => g.userId === userId),
        habits: this.prisma.getMockHabits().filter((h) => h.userId === userId),
      };
    }

    const [goals, habits] = await Promise.all([
      this.prisma.goal.findMany({ where: { userId }, orderBy: { startAt: 'asc' } }),
      this.prisma.habit.findMany({ where: { userId } }),
    ]);

    return { goals, habits };
  }

  /**
   * Processes conversational chats with the AI planning assistant.
   */
  async chatWithAssistant(userId: string, userMessage: string, history: any[] = []) {
    const { goals, habits } = await this.getUserContext(userId);
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      this.logger.warn('GEMINI_API_KEY missing. Falling back to local mock AI responses.');
      return this.getMockResponse(userMessage, goals, habits);
    }

    try {
      const formattedContents = [
        ...history,
        { role: 'user', parts: [{ text: userMessage }] }
      ];

      const pendingGoals = goals
        .filter((g) => g.status !== 'COMPLETED')
        .slice(0, 10)
        .map((g) => `${g.title} (${g.priority}, ${g.estimatedTime}m)`);
      const habitSummary = habits
        .slice(0, 10)
        .map((h) => `${h.name} (streak: ${h.currentStreak})`);

      const response = await axios.post(`${this.getGeminiUrl()}?key=${apiKey}`, {
        contents: formattedContents,
        systemInstruction: {
          parts: [{
            text: `You are Momentum AI, a premium personal productivity coach and schedule optimizer. Keep responses actionable, concise, and professional. Guide users on time blocking, habit streaks, and burnout mitigation. Current user pending tasks: ${pendingGoals.length ? pendingGoals.join('; ') : 'None'}. Current habits: ${habitSummary.length ? habitSummary.join('; ') : 'None'}.`
          }]
        }
      });

      const candidate = response.data?.candidates?.[0];
      const reply = candidate?.content?.parts?.[0]?.text;

      if (!reply) {
        throw new Error('Empty model output');
      }

      return { reply };
    } catch (err: any) {
      this.logger.error(`Gemini API error: ${err.message}`);
      return this.getMockResponse(userMessage, goals, habits);
    }
  }

  /**
   * Generates schedule optimizations for a user's upcoming goals.
   */
  async optimizeSchedule(userId: string) {
    const { goals } = await this.getUserContext(userId);

    if (goals.length === 0) {
      return {
        message: 'No upcoming goals found to optimize. Create some goals in your planner first!',
        suggestions: 'No upcoming goals found to optimize. Create some goals in your planner first!',
      };
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return this.getMockScheduleOptimizations(goals);
    }

    try {
      const prompt = `Analyze these daily goals and recommend an optimized schedule (reordering task order, recommending breaks, predicting fatigue): ${JSON.stringify(goals)}. Return a clean, concise recommendation summary followed by list of proposed time slots.`;
      
      const response = await axios.post(`${this.getGeminiUrl()}?key=${apiKey}`, {
        contents: [{ parts: [{ text: prompt }] }],
        systemInstruction: {
          parts: [{
            text: 'You are an advanced time-blocking scheduler. Rearrange tasks by priority (Urgent/High first) and time estimations. Suggest breaks. Output results clearly.'
          }]
        }
      });

      const reply = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
      return {
        message: 'Schedule optimized successfully via Momentum AI.',
        suggestions: reply || 'Could not compute suggestions.'
      };
    } catch (err: any) {
      this.logger.error(`Gemini Optimization Error: ${err.message}`);
      return this.getMockScheduleOptimizations(goals);
    }
  }

  private getMockResponse(msg: string, goals: any[] = [], habits: any[] = []): { reply: string } {
    const lower = msg.toLowerCase();
    const pending = goals.filter((g) => g.status !== 'COMPLETED');
    const highPriority = pending.filter((g) => g.priority === 'URGENT' || g.priority === 'HIGH');

    let reply = `You currently have ${pending.length} pending task(s) and ${habits.length} tracked habit(s). Ask me to optimize your schedule, check burnout risk, or review habit streaks!`;

    if (lower.includes('burnout') || lower.includes('tired') || lower.includes('fatigue')) {
      const totalMins = pending.reduce((sum, g) => sum + (g.estimatedTime || 30), 0);
      reply = `Burnout Check: You have ${pending.length} open tasks (~${totalMins} mins total, ${highPriority.length} high/urgent). Implement 50/10 focus blocks and protect a 15-minute recovery break between deep work sessions.`;
    } else if (lower.includes('schedule') || lower.includes('optimize') || lower.includes('plan') || lower.includes('task')) {
      if (pending.length === 0) {
        reply = 'Your planner has no pending tasks right now. Add a few goals in Calendar Planner and click "Optimize My Schedule" for prioritized time blocks.';
      } else {
        const topTitles = (highPriority.length ? highPriority : pending).slice(0, 3).map((g) => `"${g.title}"`).join(', ');
        reply = `Focus on ${topTitles} during your peak morning window, then group lower-priority tasks into the afternoon. Click "Optimize My Schedule" for a full ordered breakdown.`;
      }
    } else if (lower.includes('streak') || lower.includes('habit')) {
      const topHabit = [...habits].sort((a, b) => (b.currentStreak || 0) - (a.currentStreak || 0))[0];
      reply = topHabit
        ? `Your top active habit is "${topHabit.name}" (${topHabit.currentStreak}-day streak). Anchor new habits immediately after completing it to build automatic momentum.`
        : 'Consistency is the key to Momentum. Add daily habits on your Overview tab and log them consistently to build streaks.';
    }

    return { reply };
  }

  private getMockScheduleOptimizations(goals: any[]) {
    const sorted = [...goals].sort((a, b) => {
      const priorityOrder = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
      const orderA = priorityOrder[a.priority as keyof typeof priorityOrder] ?? 2;
      const orderB = priorityOrder[b.priority as keyof typeof priorityOrder] ?? 2;
      return orderA - orderB;
    });

    const suggestions = sorted.map((g) => {
      let timeBlock = '09:00 AM';
      if (g.priority === 'URGENT') timeBlock = '09:00 AM - 10:30 AM (Peak Focus)';
      else if (g.priority === 'HIGH') timeBlock = '10:45 AM - 12:00 PM (High Energy)';
      else if (g.priority === 'MEDIUM') timeBlock = '01:30 PM - 03:00 PM (Post-lunch block)';
      else timeBlock = '03:30 PM - 04:30 PM (Low intensity block)';

      return `- **${g.title}**: Suggested Slot: ${timeBlock}. Reason: Aligned with standard energy curve.`;
    }).join('\n');

    return {
      message: 'Schedule optimized successfully (Mock AI Fallback Mode).',
      suggestions: `Based on your daily priorities, here is the optimized sequence:\n\n${suggestions}\n\n*Tip: We've inserted a 15-minute recovery block at 10:30 AM to prevent burnout.*`
    };
  }
}
