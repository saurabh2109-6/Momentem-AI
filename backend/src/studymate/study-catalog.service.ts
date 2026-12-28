import { Injectable, Logger, NotFoundException, ConflictException, OnModuleInit } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { STUDYMATE_ACHIEVEMENTS, STUDYMATE_SEED_EXAMS } from './studymate.seed-data';
import { slugify } from './studymate.types';
import {
  CreateCustomExamDto,
  CreateCustomSubjectDto,
  CreateCustomTopicDto,
  ResolveQuizInputDto,
} from './dto/studymate.dto';

@Injectable()
export class StudyCatalogService implements OnModuleInit {
  private readonly logger = new Logger(StudyCatalogService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.ensureSeeded();
  }

  /**
   * Idempotently ensures core competitive/university exams, subjects, topics,
   * and achievements exist in PostgreSQL or the local JSON fallback store.
   */
  async ensureSeeded(): Promise<void> {
    if (this.prisma.isFallbackMode) {
      const exams = this.prisma.getMockTable<any>('exams');
      const subjects = this.prisma.getMockTable<any>('subjects');
      const topics = this.prisma.getMockTable<any>('topics');
      const achievements = this.prisma.getMockTable<any>('achievements');

      let changed = false;
      const now = new Date().toISOString();

      for (const seedExam of STUDYMATE_SEED_EXAMS) {
        let exam = exams.find((e) => e.slug === seedExam.slug);
        if (!exam) {
          exam = {
            id: crypto.randomUUID(),
            slug: seedExam.slug,
            name: seedExam.name,
            category: seedExam.category,
            description: seedExam.description,
            university: seedExam.university ?? null,
            course: seedExam.course ?? null,
            semester: seedExam.semester ?? null,
            isCustom: false,
            createdById: null,
            negativeMarkingDefault: Boolean(seedExam.negativeMarkingDefault),
            createdAt: now,
            updatedAt: now,
          };
          exams.push(exam);
          changed = true;
        }

        for (const seedSubject of seedExam.subjects) {
          let subject = subjects.find(
            (s) => s.examId === exam.id && s.slug === seedSubject.slug,
          );
          if (!subject) {
            subject = {
              id: crypto.randomUUID(),
              examId: exam.id,
              slug: seedSubject.slug,
              name: seedSubject.name,
              description: seedSubject.description ?? null,
              university: seedSubject.university ?? null,
              course: seedSubject.course ?? null,
              semester: seedSubject.semester ?? null,
              isCustom: false,
              createdById: null,
              createdAt: now,
              updatedAt: now,
            };
            subjects.push(subject);
            changed = true;
          }

          for (const seedTopic of seedSubject.topics) {
            const exists = topics.some(
              (t) => t.subjectId === subject.id && t.slug === seedTopic.slug,
            );
            if (!exists) {
              topics.push({
                id: crypto.randomUUID(),
                subjectId: subject.id,
                slug: seedTopic.slug,
                name: seedTopic.name,
                description: seedTopic.description ?? null,
                isCustom: false,
                createdById: null,
                createdAt: now,
                updatedAt: now,
              });
              changed = true;
            }
          }
        }
      }

      for (const seedAch of STUDYMATE_ACHIEVEMENTS) {
        if (!achievements.some((a) => a.code === seedAch.code)) {
          achievements.push({
            id: crypto.randomUUID(),
            ...seedAch,
            createdAt: now,
          });
          changed = true;
        }
      }

      if (changed) {
        this.prisma.saveMockTable('exams', exams);
        this.prisma.saveMockTable('subjects', subjects);
        this.prisma.saveMockTable('topics', topics);
        this.prisma.saveMockTable('achievements', achievements);
        this.logger.log(`Seeded StudyMate catalog in fallback JSON storage (${exams.length} exams).`);
      }
      return;
    }

    try {
      const existingCount = await this.prisma.exam.count();
      if (existingCount === 0) {
        for (const seedExam of STUDYMATE_SEED_EXAMS) {
          const exam = await this.prisma.exam.upsert({
            where: { slug: seedExam.slug },
            update: {},
            create: {
              slug: seedExam.slug,
              name: seedExam.name,
              category: seedExam.category,
              description: seedExam.description,
              university: seedExam.university ?? null,
              course: seedExam.course ?? null,
              semester: seedExam.semester ?? null,
              isCustom: false,
              negativeMarkingDefault: Boolean(seedExam.negativeMarkingDefault),
            },
          });

          for (const seedSubject of seedExam.subjects) {
            const subject = await this.prisma.subject.upsert({
              where: { examId_slug: { examId: exam.id, slug: seedSubject.slug } },
              update: {},
              create: {
                examId: exam.id,
                slug: seedSubject.slug,
                name: seedSubject.name,
                description: seedSubject.description ?? null,
                university: seedSubject.university ?? null,
                course: seedSubject.course ?? null,
                semester: seedSubject.semester ?? null,
                isCustom: false,
              },
            });

            for (const seedTopic of seedSubject.topics) {
              await this.prisma.topic.upsert({
                where: { subjectId_slug: { subjectId: subject.id, slug: seedTopic.slug } },
                update: {},
                create: {
                  subjectId: subject.id,
                  slug: seedTopic.slug,
                  name: seedTopic.name,
                  description: seedTopic.description ?? null,
                  isCustom: false,
                },
              });
            }
          }
        }
      }

      for (const seedAch of STUDYMATE_ACHIEVEMENTS) {
        await this.prisma.achievement.upsert({
          where: { code: seedAch.code },
          update: {},
          create: seedAch,
        });
      }
    } catch (err: any) {
      this.logger.warn(`StudyMate seed check skipped: ${err.message}`);
    }
  }

  async listExams(userId: string, category?: string) {
    if (this.prisma.isFallbackMode) {
      const exams = this.prisma.getMockTable<any>('exams');
      const subjects = this.prisma.getMockTable<any>('subjects');
      const topics = this.prisma.getMockTable<any>('topics');

      return exams
        .filter(
          (e) =>
            (!e.isCustom || e.createdById === userId) &&
            (!category || e.category === category),
        )
        .map((e) => {
          const examSubjects = subjects.filter(
            (s) => s.examId === e.id && (!s.isCustom || s.createdById === userId),
          );
          const subjectIds = new Set(examSubjects.map((s) => s.id));
          const topicCount = topics.filter(
            (t) => subjectIds.has(t.subjectId) && (!t.isCustom || t.createdById === userId),
          ).length;
          return {
            ...e,
            subjectCount: examSubjects.length,
            topicCount,
          };
        });
    }

    const exams = await this.prisma.exam.findMany({
      where: {
        OR: [{ isCustom: false }, { createdById: userId }],
        ...(category ? { category } : {}),
      },
      include: {
        subjects: {
          where: { OR: [{ isCustom: false }, { createdById: userId }] },
          include: {
            topics: {
              where: { OR: [{ isCustom: false }, { createdById: userId }] },
              select: { id: true },
            },
          },
        },
      },
      orderBy: [{ isCustom: 'asc' }, { name: 'asc' }],
    });

    return exams.map((e) => {
      const topicCount = e.subjects.reduce((acc, s) => acc + s.topics.length, 0);
      const { subjects: examSubjects, ...rest } = e;
      return {
        ...rest,
        subjectCount: examSubjects.length,
        topicCount,
      };
    });
  }

  async getExamHierarchy(examId: string, userId: string) {
    if (this.prisma.isFallbackMode) {
      const exam = this.prisma
        .getMockTable<any>('exams')
        .find((e) => e.id === examId && (!e.isCustom || e.createdById === userId));
      if (!exam) {
        throw new NotFoundException('Examination not found');
      }
      const subjects = this.prisma
        .getMockTable<any>('subjects')
        .filter((s) => s.examId === examId && (!s.isCustom || s.createdById === userId));
      const allTopics = this.prisma.getMockTable<any>('topics');
      return {
        ...exam,
        subjects: subjects.map((s) => ({
          ...s,
          topics: allTopics.filter(
            (t) => t.subjectId === s.id && (!t.isCustom || t.createdById === userId),
          ),
        })),
      };
    }

    const exam = await this.prisma.exam.findFirst({
      where: {
        id: examId,
        OR: [{ isCustom: false }, { createdById: userId }],
      },
      include: {
        subjects: {
          where: { OR: [{ isCustom: false }, { createdById: userId }] },
          orderBy: [{ isCustom: 'asc' }, { name: 'asc' }],
          include: {
            topics: {
              where: { OR: [{ isCustom: false }, { createdById: userId }] },
              orderBy: [{ isCustom: 'asc' }, { name: 'asc' }],
            },
          },
        },
      },
    });

    if (!exam) {
      throw new NotFoundException('Examination not found');
    }
    return exam;
  }

  async resolveQuizContext(
    examId: string,
    subjectId: string,
    topicIds: string[],
    userId: string,
  ) {
    const hierarchy = await this.getExamHierarchy(examId, userId);
    const subject = (hierarchy.subjects || []).find((s: any) => s.id === subjectId);
    if (!subject) {
      throw new NotFoundException('Subject not found under the selected examination');
    }

    const matchedTopics = (subject.topics || []).filter((t: any) => topicIds.includes(t.id));
    if (matchedTopics.length === 0) {
      throw new NotFoundException('No valid topics selected for this subject');
    }

    return {
      exam: hierarchy,
      subject,
      topics: matchedTopics,
    };
  }

  async createCustomExam(userId: string, dto: CreateCustomExamDto) {
    const baseSlug = `${slugify(dto.name)}-${userId.slice(0, 6)}-${Date.now().toString(36)}`;
    const category = dto.category || (dto.university ? 'UNIVERSITY' : 'CUSTOM');

    if (this.prisma.isFallbackMode) {
      const exams = this.prisma.getMockTable<any>('exams');
      const duplicate = exams.find(
        (e) =>
          e.createdById === userId &&
          e.name.toLowerCase() === dto.name.toLowerCase() &&
          (e.university || '') === (dto.university || '') &&
          (e.semester || '') === (dto.semester || ''),
      );
      if (duplicate) {
        throw new ConflictException('You already created this exam');
      }
      const now = new Date().toISOString();
      const created = {
        id: crypto.randomUUID(),
        slug: baseSlug,
        name: dto.name,
        category,
        description: dto.description || 'Custom examination created by student',
        university: dto.university ?? null,
        course: dto.course ?? null,
        semester: dto.semester ?? null,
        isCustom: true,
        createdById: userId,
        negativeMarkingDefault: Boolean(dto.negativeMarkingDefault),
        createdAt: now,
        updatedAt: now,
      };
      exams.push(created);
      this.prisma.saveMockTable('exams', exams);
      return created;
    }

    return this.prisma.exam.create({
      data: {
        slug: baseSlug,
        name: dto.name,
        category,
        description: dto.description || 'Custom examination created by student',
        university: dto.university ?? null,
        course: dto.course ?? null,
        semester: dto.semester ?? null,
        isCustom: true,
        createdById: userId,
        negativeMarkingDefault: Boolean(dto.negativeMarkingDefault),
      },
    });
  }

  async createCustomSubject(userId: string, dto: CreateCustomSubjectDto) {
    await this.getExamHierarchy(dto.examId, userId);
    const slug = `${slugify(dto.name)}-${Date.now().toString(36)}`;

    if (this.prisma.isFallbackMode) {
      const subjects = this.prisma.getMockTable<any>('subjects');
      const duplicate = subjects.find(
        (s) =>
          s.examId === dto.examId &&
          s.name.toLowerCase() === dto.name.toLowerCase() &&
          (s.university || '') === (dto.university || '') &&
          (s.semester || '') === (dto.semester || '') &&
          (!s.isCustom || s.createdById === userId),
      );
      if (duplicate) {
        throw new ConflictException('Subject already exists for this examination');
      }
      const now = new Date().toISOString();
      const created = {
        id: crypto.randomUUID(),
        examId: dto.examId,
        slug,
        name: dto.name,
        description: dto.description ?? null,
        university: dto.university ?? null,
        course: dto.course ?? null,
        semester: dto.semester ?? null,
        isCustom: true,
        createdById: userId,
        createdAt: now,
        updatedAt: now,
      };
      subjects.push(created);
      this.prisma.saveMockTable('subjects', subjects);
      return { ...created, topics: [] };
    }

    const created = await this.prisma.subject.create({
      data: {
        examId: dto.examId,
        slug,
        name: dto.name,
        description: dto.description ?? null,
        university: dto.university ?? null,
        course: dto.course ?? null,
        semester: dto.semester ?? null,
        isCustom: true,
        createdById: userId,
      },
    });
    return { ...created, topics: [] };
  }

  async createCustomTopic(userId: string, dto: CreateCustomTopicDto) {
    const slug = `${slugify(dto.name)}-${Date.now().toString(36)}`;

    if (this.prisma.isFallbackMode) {
      const subjects = this.prisma.getMockTable<any>('subjects');
      const subject = subjects.find((s) => s.id === dto.subjectId);
      if (!subject) {
        throw new NotFoundException('Subject not found');
      }
      const topics = this.prisma.getMockTable<any>('topics');
      const duplicate = topics.find(
        (t) =>
          t.subjectId === dto.subjectId &&
          t.name.toLowerCase() === dto.name.toLowerCase() &&
          (!t.isCustom || t.createdById === userId),
      );
      if (duplicate) {
        throw new ConflictException('Topic already exists under this subject');
      }
      const now = new Date().toISOString();
      const created = {
        id: crypto.randomUUID(),
        subjectId: dto.subjectId,
        slug,
        name: dto.name,
        description: dto.description ?? null,
        isCustom: true,
        createdById: userId,
        createdAt: now,
        updatedAt: now,
      };
      topics.push(created);
      this.prisma.saveMockTable('topics', topics);
      return created;
    }

    const subject = await this.prisma.subject.findUnique({ where: { id: dto.subjectId } });
    if (!subject) {
      throw new NotFoundException('Subject not found');
    }

    return this.prisma.topic.create({
      data: {
        subjectId: dto.subjectId,
        slug,
        name: dto.name,
        description: dto.description ?? null,
        isCustom: true,
        createdById: userId,
      },
    });
  }

  /**
   * Resolves typed Course, Exam, Subject, and Topic directly when starting a quiz or battle.
   * Reuses matching existing catalog records or creates custom entries idempotently.
   */
  async resolveOrCreateCustomContext(userId: string, dto: ResolveQuizInputDto) {
    const course = dto.course?.trim() || null;
    const examName = dto.examName.trim();
    const subjectName = dto.subjectName.trim();
    const topicName = dto.topicName.trim();
    const now = new Date().toISOString();

    if (this.prisma.isFallbackMode) {
      const exams = this.prisma.getMockTable<any>('exams');
      const subjects = this.prisma.getMockTable<any>('subjects');
      const topics = this.prisma.getMockTable<any>('topics');
      let changed = false;

      let exam = exams.find(
        (e) =>
          (!e.isCustom || e.createdById === userId) &&
          String(e.name).toLowerCase() === examName.toLowerCase(),
      );
      if (!exam) {
        exam = {
          id: crypto.randomUUID(),
          slug: `${slugify(examName)}-${userId.slice(0, 6)}-${Date.now().toString(36)}`,
          name: examName,
          category: course ? 'UNIVERSITY' : 'CUSTOM',
          description: course ? `Course: ${course}` : 'Custom examination',
          university: null,
          course,
          semester: null,
          isCustom: true,
          createdById: userId,
          negativeMarkingDefault: false,
          createdAt: now,
          updatedAt: now,
        };
        exams.push(exam);
        changed = true;
      }

      let subject = subjects.find(
        (s) =>
          s.examId === exam.id &&
          (!s.isCustom || s.createdById === userId) &&
          String(s.name).toLowerCase() === subjectName.toLowerCase(),
      );
      if (!subject) {
        subject = {
          id: crypto.randomUUID(),
          examId: exam.id,
          slug: `${slugify(subjectName)}-${Date.now().toString(36)}`,
          name: subjectName,
          description: course ? `Course: ${course}` : null,
          university: null,
          course,
          semester: null,
          isCustom: true,
          createdById: userId,
          createdAt: now,
          updatedAt: now,
        };
        subjects.push(subject);
        changed = true;
      }

      let topic = topics.find(
        (t) =>
          t.subjectId === subject.id &&
          (!t.isCustom || t.createdById === userId) &&
          String(t.name).toLowerCase() === topicName.toLowerCase(),
      );
      if (!topic) {
        topic = {
          id: crypto.randomUUID(),
          subjectId: subject.id,
          slug: `${slugify(topicName)}-${Date.now().toString(36)}`,
          name: topicName,
          description: null,
          isCustom: true,
          createdById: userId,
          createdAt: now,
          updatedAt: now,
        };
        topics.push(topic);
        changed = true;
      }

      if (changed) {
        this.prisma.saveMockTable('exams', exams);
        this.prisma.saveMockTable('subjects', subjects);
        this.prisma.saveMockTable('topics', topics);
      }

      return {
        examId: exam.id,
        subjectId: subject.id,
        topicId: topic.id,
        course: course || exam.course || null,
        examName: exam.name,
        subjectName: subject.name,
        topicName: topic.name,
      };
    }

    // PostgreSQL / Prisma mode
    let exam = await this.prisma.exam.findFirst({
      where: {
        name: { equals: examName, mode: 'insensitive' },
        OR: [{ isCustom: false }, { createdById: userId }],
      },
    });
    if (!exam) {
      exam = await this.prisma.exam.create({
        data: {
          slug: `${slugify(examName)}-${userId.slice(0, 6)}-${Date.now().toString(36)}`,
          name: examName,
          category: course ? 'UNIVERSITY' : 'CUSTOM',
          description: course ? `Course: ${course}` : 'Custom examination',
          course,
          isCustom: true,
          createdById: userId,
          negativeMarkingDefault: false,
        },
      });
    }

    let subject = await this.prisma.subject.findFirst({
      where: {
        examId: exam.id,
        name: { equals: subjectName, mode: 'insensitive' },
        OR: [{ isCustom: false }, { createdById: userId }],
      },
    });
    if (!subject) {
      subject = await this.prisma.subject.create({
        data: {
          examId: exam.id,
          slug: `${slugify(subjectName)}-${Date.now().toString(36)}`,
          name: subjectName,
          description: course ? `Course: ${course}` : null,
          course,
          isCustom: true,
          createdById: userId,
        },
      });
    }

    let topic = await this.prisma.topic.findFirst({
      where: {
        subjectId: subject.id,
        name: { equals: topicName, mode: 'insensitive' },
        OR: [{ isCustom: false }, { createdById: userId }],
      },
    });
    if (!topic) {
      topic = await this.prisma.topic.create({
        data: {
          subjectId: subject.id,
          slug: `${slugify(topicName)}-${Date.now().toString(36)}`,
          name: topicName,
          isCustom: true,
          createdById: userId,
        },
      });
    }

    return {
      examId: exam.id,
      subjectId: subject.id,
      topicId: topic.id,
      course: course || exam.course || null,
      examName: exam.name,
      subjectName: subject.name,
      topicName: topic.name,
    };
  }
}
