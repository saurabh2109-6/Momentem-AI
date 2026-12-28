import { PrismaClient } from '@prisma/client';
import {
  STUDYMATE_ACHIEVEMENTS,
  STUDYMATE_SEED_EXAMS,
} from '../src/studymate/studymate.seed-data';

const prisma = new PrismaClient();

async function main() {
  for (const exam of STUDYMATE_SEED_EXAMS) {
    const savedExam = await prisma.exam.upsert({
      where: { slug: exam.slug },
      update: {
        name: exam.name,
        category: exam.category,
        description: exam.description,
        university: exam.university ?? null,
        course: exam.course ?? null,
        semester: exam.semester ?? null,
        negativeMarkingDefault: Boolean(exam.negativeMarkingDefault),
      },
      create: {
        slug: exam.slug,
        name: exam.name,
        category: exam.category,
        description: exam.description,
        university: exam.university ?? null,
        course: exam.course ?? null,
        semester: exam.semester ?? null,
        isCustom: false,
        negativeMarkingDefault: Boolean(exam.negativeMarkingDefault),
      },
    });

    for (const subject of exam.subjects) {
      const savedSubject = await prisma.subject.upsert({
        where: {
          examId_slug: {
            examId: savedExam.id,
            slug: subject.slug,
          },
        },
        update: {
          name: subject.name,
          description: subject.description ?? null,
          university: subject.university ?? null,
          course: subject.course ?? null,
          semester: subject.semester ?? null,
        },
        create: {
          examId: savedExam.id,
          slug: subject.slug,
          name: subject.name,
          description: subject.description ?? null,
          university: subject.university ?? null,
          course: subject.course ?? null,
          semester: subject.semester ?? null,
          isCustom: false,
        },
      });

      for (const topic of subject.topics) {
        await prisma.topic.upsert({
          where: {
            subjectId_slug: {
              subjectId: savedSubject.id,
              slug: topic.slug,
            },
          },
          update: {
            name: topic.name,
            description: topic.description ?? null,
          },
          create: {
            subjectId: savedSubject.id,
            slug: topic.slug,
            name: topic.name,
            description: topic.description ?? null,
            isCustom: false,
          },
        });
      }
    }
  }

  for (const achievement of STUDYMATE_ACHIEVEMENTS) {
    await prisma.achievement.upsert({
      where: { code: achievement.code },
      update: {
        title: achievement.title,
        description: achievement.description,
        icon: achievement.icon,
        xpReward: achievement.xpReward,
      },
      create: achievement,
    });
  }

  console.log(
    `Seeded ${STUDYMATE_SEED_EXAMS.length} exams and ${STUDYMATE_ACHIEVEMENTS.length} achievements.`,
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
