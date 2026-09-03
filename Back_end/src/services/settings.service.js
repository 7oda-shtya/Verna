import { prisma } from '../db.js';

export const getAppSettings = () => prisma.appSettings.upsert({
  where: { id: 'singleton' },
  update: {},
  create: { id: 'singleton' },
});
