import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const docs = defineCollection({
  loader: glob({
    base: './docs/content',
    pattern: '**/*.md',
    generateId: ({ entry }) => entry.replace(/\.md$/i, ''),
  }),
  schema: z.object({
    title: z.string().optional(),
    description: z.string().optional(),
    layout: z.enum(['doc', 'team', 'links']).optional(),
    status: z.enum(['stable', 'wip', 'outdated']).optional(),
    order: z.number().optional(),
  }),
});

export const collections = { docs };
