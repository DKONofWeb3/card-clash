// apps/server/src/prisma.ts
import pkg from '@prisma/client';

const { PrismaClient } = pkg as unknown as {
  PrismaClient: new (...args: any[]) => any;
};

export const prisma = new PrismaClient();
