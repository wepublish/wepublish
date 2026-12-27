import { PrismaClient } from '@prisma/client';

export const rememberPortrait = async (
  prisma: Pick<PrismaClient, 'portrait'>,
  imageId: string | null | undefined
) => {
  if (imageId) {
    await prisma.portrait.createMany({
      data: [{ imageId }],
      skipDuplicates: true,
    });
  }
};
